"""The learning outline is private and rolls up lessons plus assessment attempts."""
from uuid import uuid4


def test_learning_navigation_requires_enrollment(api_client, student_factory, course_factory):
    course = course_factory(published=2)
    learner = student_factory()
    endpoint = f"/api/me/courses/{course['id']}/navigation"
    assert api_client.get(endpoint).status_code == 401
    assert api_client.get(endpoint, headers=learner["headers"]).status_code == 403

    enrolled = api_client.put(f"/api/me/enrollments/{course['id']}", headers=learner["headers"])
    assert enrolled.status_code == 200, enrolled.text
    result = api_client.get(endpoint, headers=learner["headers"])
    assert result.status_code == 200, result.text
    body = result.json()
    assert body["progress"] == {
        "completed": 0, "total": 2, "percent": 0, "status": "NotStarted"
    }
    topic = body["modules"][0]["topics"][0]
    assert len(topic["items"]) == 2  # Hidden lesson is not counted.
    assert all(item["type"] == "lesson" for item in topic["items"])
    assert all(item["status"] == "NotStarted" for item in topic["items"])

    saved = api_client.put(
        f"/api/me/lessons/{course['lessons'][0]}/progress",
        headers=learner["headers"], json={"status": "InProgress"},
    )
    assert saved.status_code == 200, saved.text
    started = api_client.get(endpoint, headers=learner["headers"]).json()
    assert started["progress"]["status"] == "InProgress"
    assert started["continueItem"]["id"] == course["lessons"][0]

    saved = api_client.put(
        f"/api/me/lessons/{course['lessons'][0]}/progress",
        headers=learner["headers"], json={"status": "Completed"},
    )
    assert saved.status_code == 200, saved.text
    partly = api_client.get(endpoint, headers=learner["headers"]).json()
    assert partly["progress"]["percent"] == 50
    assert partly["continueItem"]["id"] == course["lessons"][1]


def test_learning_navigation_counts_tests(api_client, course_factory, student_factory, learning_db):
    course = course_factory(published=1)
    learner = student_factory()
    test_id, q_id, wrong_id, right_id = [str(uuid4()) for _ in range(4)]
    learning_db(
        'INSERT INTO tests ("Id", "TopicId", "Title", "Description", "SortOrder", "CreatedAtUtc") '
        f"SELECT '{test_id}', t.\"Id\", 'Knowledge check', '', 3, NOW() "
        "FROM topics t JOIN modules m ON m.\"Id\" = t.\"ModuleId\" "
        f"WHERE m.\"CourseId\" = '{course['id']}' LIMIT 1;\n"
        'INSERT INTO test_questions ("Id", "TestId", "Text", "SortOrder") '
        f"VALUES ('{q_id}', '{test_id}', 'Question', 1);\n"
        'INSERT INTO answer_options ("Id", "QuestionId", "Text", "IsCorrect", "SortOrder") '
        f"VALUES ('{wrong_id}', '{q_id}', 'Wrong', false, 1), "
        f"('{right_id}', '{q_id}', 'Right', true, 2);"
    )
    assert api_client.put(f"/api/me/enrollments/{course['id']}", headers=learner["headers"]).status_code == 200
    endpoint = f"/api/me/courses/{course['id']}/navigation"
    initial = api_client.get(endpoint, headers=learner["headers"]).json()
    assert initial["progress"]["total"] == 2
    assert any(item["type"] == "test" for item in initial["modules"][0]["topics"][0]["items"])

    wrong = api_client.post(
        f"/api/tests/{test_id}/attempts", headers=learner["headers"],
        json={"answers": [{"questionId": q_id, "answerOptionId": wrong_id}]},
    )
    assert wrong.status_code == 200, wrong.text
    assert wrong.json()["isPassed"] is False
    started = api_client.get(endpoint, headers=learner["headers"]).json()
    assert started["progress"]["status"] == "InProgress"
    assert started["continueItem"]["type"] == "test"

    right = api_client.post(
        f"/api/tests/{test_id}/attempts", headers=learner["headers"],
        json={"answers": [{"questionId": q_id, "answerOptionId": right_id}]},
    )
    assert right.status_code == 200, right.text
    assert right.json()["isPassed"] is True
    updated = api_client.get(endpoint, headers=learner["headers"]).json()
    assert updated["progress"]["completed"] == 1
    assert updated["progress"]["percent"] == 50
