"""End-to-end tests for draft course structure authoring.

Uses the existing Compose API and student_factory fixtures; does not need a
preconfigured Author account because student_factory provisions an Author.
"""

from uuid import uuid4


def _course(api_client, author):
    response = api_client.post(
        "/api/courses",
        headers=author["headers"],
        json={"title": f"Editor test {uuid4()}", "description": "Course structure"},
    )
    assert response.status_code == 201, response.text
    return response.json()["id"]


def test_author_builds_and_publishes_course(api_client, student_factory):
    author = student_factory(role="Author")
    course_id = _course(api_client, author)
    headers = author["headers"]

    module = api_client.post(
        f"/api/author/courses/{course_id}/modules",
        headers=headers, json={"title": "WAL", "description": "WAL internals"},
    )
    assert module.status_code == 200, module.text
    module_id = module.json()["id"]

    topic = api_client.post(
        f"/api/author/modules/{module_id}/topics",
        headers=headers, json={"title": "Records", "description": "WAL records"},
    )
    assert topic.status_code == 200, topic.text
    topic_id = topic.json()["id"]

    lesson = api_client.post(
        f"/api/author/topics/{topic_id}/lessons",
        headers=headers, json={"title": "Record format", "content": "Description of records"},
    )
    assert lesson.status_code == 200, lesson.text
    lesson_id = lesson.json()["id"]

    edit = api_client.put(
        f"/api/author/lessons/{lesson_id}", headers=headers,
        json={"title": "Record format v2", "content": "Updated material"},
    )
    assert edit.status_code == 200, edit.text

    outline = api_client.get(f"/api/author/courses/{course_id}/editor", headers=headers)
    assert outline.status_code == 200, outline.text
    payload = outline.json()
    assert payload["status"] == "Draft"
    assert payload["modules"][0]["topics"][0]["lessons"][0]["content"] == "Updated material"

    published = api_client.post(f"/api/courses/{course_id}/publish", headers=headers)
    assert published.status_code == 200, published.text
    assert published.json()["status"] == "Published"

    structure = api_client.get(f"/api/courses/{course_id}/structure")
    assert structure.status_code == 200, structure.text
    assert structure.json()["modules"][0]["topics"][0]["items"][0]["title"] == "Record format v2"

    locked = api_client.put(
        f"/api/author/lessons/{lesson_id}", headers=headers,
        json={"title": "Overwrite", "content": "Should not save"},
    )
    assert locked.status_code == 409, locked.text


def test_author_content_enforces_access_and_validates_input(api_client, student_factory):
    author = student_factory(role="Author")
    other = student_factory(role="Author")
    student = student_factory()
    course_id = _course(api_client, author)
    url = f"/api/author/courses/{course_id}/modules"
    body = {"title": "Module", "description": "Description"}

    assert api_client.post(url, json=body).status_code == 401
    assert api_client.post(url, json=body, headers=student["headers"]).status_code == 403
    assert api_client.post(url, json=body, headers=other["headers"]).status_code == 403
    assert api_client.get(f"/api/author/courses/{course_id}/editor", headers=other["headers"]).status_code == 403

    invalid = api_client.post(
        url, headers=author["headers"],
        json={"title": "  ", "description": "Not blank"},
    )
    assert invalid.status_code == 400, invalid.text

    created = api_client.post(url, json=body, headers=author["headers"])
    assert created.status_code == 200, created.text
    removed = api_client.delete(
        f"/api/author/modules/{created.json()['id']}", headers=author["headers"]
    )
    assert removed.status_code == 204, removed.text
