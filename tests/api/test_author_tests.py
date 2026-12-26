"""Integration tests for the author test editor and its relationship to learning."""

from uuid import uuid4


def _author_course(api_client, author):
    response = api_client.post(
        "/api/courses", headers=author["headers"],
        json={"title": f"Test editor {uuid4()}", "description": "Author test integration"},
    )
    assert response.status_code == 201, response.text
    course_id = response.json()["id"]
    module = api_client.post(
        f"/api/author/courses/{course_id}/modules", headers=author["headers"],
        json={"title": "PostgreSQL", "description": "Module"},
    )
    assert module.status_code == 200, module.text
    topic = api_client.post(
        f"/api/author/modules/{module.json()['id']}/topics", headers=author["headers"],
        json={"title": "WAL", "description": "Topic"},
    )
    assert topic.status_code == 200, topic.text
    topic_id = topic.json()["id"]
    lesson = api_client.post(
        f"/api/author/topics/{topic_id}/lessons", headers=author["headers"],
        json={"title": "Log records", "content": "WAL content"},
    )
    assert lesson.status_code == 200, lesson.text
    return course_id, topic_id, lesson.json()["id"]


def _payload(lesson_id=None):
    return {
        "title": "WAL knowledge check",
        "description": "One correct answer per question",
        "lessonId": lesson_id,
        "questions": [
            {
                "text": "What is WAL?",
                "answerOptions": [
                    {"text": "Write-Ahead Log", "isCorrect": True},
                    {"text": "Write After Lock", "isCorrect": False},
                    {"text": "Wide Area LAN", "isCorrect": False},
                ],
            }
        ],
    }


def test_author_creates_edits_and_publishes_test(api_client, student_factory):
    author = student_factory(role="Author")
    student = student_factory()
    course_id, topic_id, lesson_id = _author_course(api_client, author)
    headers = author["headers"]

    create = api_client.post(
        f"/api/author/topics/{topic_id}/tests", headers=headers, json=_payload(lesson_id),
    )
    assert create.status_code == 200, create.text
    test_id = create.json()["id"]
    assert create.json()["lessonId"] == lesson_id
    assert create.json()["questions"][0]["answerOptions"][0]["isCorrect"] is True

    listing = api_client.get(f"/api/author/topics/{topic_id}/tests", headers=headers)
    assert listing.status_code == 200, listing.text
    assert [test["id"] for test in listing.json()] == [test_id]

    edited = _payload(None)
    edited["title"] = "Updated WAL knowledge check"
    updated = api_client.put(f"/api/author/tests/{test_id}", headers=headers, json=edited)
    assert updated.status_code == 200, updated.text
    assert updated.json()["lessonId"] is None
    assert updated.json()["title"] == edited["title"]

    published = api_client.post(f"/api/courses/{course_id}/publish", headers=headers)
    assert published.status_code == 200, published.text

    # Public test DTO must not leak the correct answer flags.
    delivered = api_client.get(f"/api/tests/{test_id}", headers=student["headers"])
    assert delivered.status_code == 200, delivered.text
    question = delivered.json()["questions"][0]
    assert all("isCorrect" not in answer for answer in question["answerOptions"])

    enrolled = api_client.put(f"/api/me/enrollments/{course_id}", headers=student["headers"])
    assert enrolled.status_code == 200, enrolled.text
    result = api_client.post(
        f"/api/tests/{test_id}/attempts", headers=student["headers"],
        json={"answers": [{
            "questionId": question["id"],
            "answerOptionId": question["answerOptions"][0]["id"],
        }]},
    )
    assert result.status_code == 200, result.text
    assert result.json()["isPassed"] is True

    progress = api_client.get(
        f"/api/me/courses/{course_id}/navigation", headers=student["headers"],
    )
    assert progress.status_code == 200, progress.text
    items = progress.json()["modules"][0]["topics"][0]["items"]
    assert any(item["id"] == test_id and item["status"] == "Completed" for item in items)

    blocked = api_client.put(f"/api/author/tests/{test_id}", headers=headers, json=_payload())
    assert blocked.status_code == 409, blocked.text
    assert api_client.delete(f"/api/author/tests/{test_id}", headers=headers).status_code == 409


def test_author_test_access_validation_and_delete(api_client, student_factory):
    author = student_factory(role="Author")
    other = student_factory(role="Author")
    student = student_factory()
    course_id, topic_id, lesson_id = _author_course(api_client, author)
    url = f"/api/author/topics/{topic_id}/tests"
    body = _payload(lesson_id)

    assert api_client.get(url).status_code == 401
    assert api_client.post(url, json=body).status_code == 401
    assert api_client.post(url, headers=student["headers"], json=body).status_code == 403
    assert api_client.post(url, headers=other["headers"], json=body).status_code == 403
    assert api_client.get(url, headers=other["headers"]).status_code == 403

    wrong_lesson = _payload(str(uuid4()))
    assert api_client.post(url, headers=author["headers"], json=wrong_lesson).status_code == 400

    invalid = _payload()
    invalid["questions"][0]["answerOptions"][1]["isCorrect"] = True
    assert api_client.post(url, headers=author["headers"], json=invalid).status_code == 400

    missing_answer = _payload()
    missing_answer["questions"][0]["answerOptions"] = []
    assert api_client.post(url, headers=author["headers"], json=missing_answer).status_code == 400

    created = api_client.post(url, headers=author["headers"], json=body)
    assert created.status_code == 200, created.text
    test_id = created.json()["id"]
    assert api_client.put(
        f"/api/author/tests/{test_id}", headers=other["headers"], json=body,
    ).status_code == 403
    assert api_client.delete(f"/api/author/tests/{test_id}", headers=other["headers"]).status_code == 403
    deleted = api_client.delete(f"/api/author/tests/{test_id}", headers=author["headers"])
    assert deleted.status_code == 204, deleted.text
    assert api_client.get(url, headers=author["headers"]).json() == []

    # A test is always part of a topic; the optional lesson link is constrained to that topic.
    second_module = api_client.post(
        f"/api/author/courses/{course_id}/modules", headers=author["headers"],
        json={"title": "Other", "description": "Other"},
    )
    assert second_module.status_code == 200, second_module.text
    other_topic = api_client.post(
        f"/api/author/modules/{second_module.json()['id']}/topics", headers=author["headers"],
        json={"title": "Elsewhere", "description": "Elsewhere"},
    )
    assert other_topic.status_code == 200, other_topic.text
    assert api_client.post(
        f"/api/author/topics/{other_topic.json()['id']}/tests",
        headers=author["headers"], json=body,
    ).status_code == 400
