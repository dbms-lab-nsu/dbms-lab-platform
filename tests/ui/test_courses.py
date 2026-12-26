import re
from uuid import uuid4

import pytest
from playwright.sync_api import expect


COURSE_ID = "11111111-1111-1111-1111-111111111101"
FIRST_ID = "11111111-1111-1111-1111-111111111113"
SECOND_ID = "11111111-1111-1111-1111-111111111123"
COURSE = "Отказоустойчивость и высокодоступность"
FIRST = "Что такое физическая репликация и WAL"
SECOND = "Отличия логической репликации от физической"


@pytest.fixture
def student(page, registered_user):
    page.goto("/login")
    page.get_by_label("Email", exact=True).fill(registered_user["email"])
    page.get_by_label("Пароль", exact=True).fill(registered_user["password"])
    page.get_by_role("button", name="Войти", exact=True).click()
    expect(page).to_have_url(re.compile(r"/profile$"))
    return page


def enroll(page):
    page.goto(f"/courses/{COURSE_ID}")
    page.get_by_role("button", name="Начать обучение").click()
    expect(page.get_by_role("region", name="Навигация по курсу")).to_be_visible()


@pytest.mark.integration
def test_catalog_and_guest_course(page):
    page.goto("/courses")
    main = page.get_by_role("main")
    course = main.locator(f'a[href="/courses/{COURSE_ID}"]')
    cards = main.locator('a[href^="/courses/"]')
    forward = main.get_by_role("button", name="Вперед", exact=True)
    expect(cards.first).to_be_visible()
    current_page = 1

    while course.count() == 0:
        assert forward.is_visible() and forward.is_enabled(), (
            f"Demo course {COURSE_ID} was not found in the catalog"
        )
        current_page += 1
        with page.expect_response(
            re.compile(rf"/api/courses\?page={current_page}&pageSize=\d+$")
        ) as response:
            forward.click()

        assert response.value.ok
        items = response.value.json()["items"]
        assert items, f"Catalog page {current_page} returned no courses"
        first_id = items[0]["id"]
        expect(main.locator(f'a[href="/courses/{first_id}"]')).to_be_visible()
        expect(main.get_by_text(
            re.compile(rf"^Страница {current_page} из \d+$")
        )).to_be_visible()

    expect(course).to_contain_text(COURSE)
    course.click()
    expect(page).to_have_url(re.compile(f"/courses/{COURSE_ID}$"))
    expect(main.get_by_role("heading", level=1, name=COURSE)).to_be_visible()
    expect(main.get_by_text(FIRST, exact=True)).to_be_visible()
    expect(main.get_by_text("Недоступно", exact=True)).to_have_count(4)
    expect(main.locator('a[href^="/lessons/"]')).to_have_count(0)
    expect(main.get_by_role("link", name="Войдите")).to_be_visible()


@pytest.mark.integration
def test_guest_lesson_requires_login(page):
    page.goto(f"/lessons/{FIRST_ID}")
    main = page.get_by_role("main")
    expect(main.get_by_role("alert")).to_have_text(
        "Для просмотра материала необходимо войти."
    )
    expect(main.get_by_role("article")).to_have_count(0)
    main.get_by_role("link", name="Войти", exact=True).click()
    expect(page).to_have_url(re.compile(r"/login$"))


@pytest.mark.integration
def test_lesson_without_enrollment(student):
    student.goto(f"/lessons/{FIRST_ID}")
    article = student.get_by_role("article")
    expect(article.get_by_role("heading", name=FIRST)).to_be_visible()
    expect(article).to_contain_text("Физическая репликация копирует кластер")
    expect(article.locator("p").first).to_be_visible()
    expect(article.locator("ul > li")).to_have_count(3)
    expect(article).not_to_contain_text("<p>")
    expect(article).not_to_contain_text("<ul>")
    expect(article).not_to_contain_text("<li>")
    expect(article.get_by_role("button", name="Завершить урок")).to_have_count(0)
    link = article.get_by_role("link", name="Запишитесь на курс для сохранения прогресса")
    expect(link).to_have_attribute("href", f"/courses/{COURSE_ID}")


@pytest.mark.integration
def test_enrollment_and_lesson_completion(student):
    enroll(student)
    student.get_by_role("link", name=FIRST, exact=True).click()
    expect(student).to_have_url(re.compile(f"/lessons/{FIRST_ID}$"))
    article = student.get_by_role("article")
    finish = article.get_by_role("button", name="Завершить урок")
    expect(finish).to_be_enabled()
    finish.click()
    expect(article.get_by_text("Урок завершён", exact=True)).to_be_visible()
    student.reload()
    expect(article.get_by_text("Урок завершён", exact=True)).to_be_visible()
    expect(finish).to_have_count(0)
    student.get_by_role("link", name="← Вернуться к курсу").click()
    expect(student.get_by_text(re.compile(r"Прогресс:\s*1 из 5"))).to_be_visible()


@pytest.mark.integration
def test_lesson_navigation(student):
    student.goto(f"/lessons/{FIRST_ID}")
    structure = student.get_by_role("navigation", name="Структура курса")
    active = structure.locator('[aria-current="page"]')
    expect(active).to_have_text(FIRST)
    transitions = student.get_by_role("navigation", name="Переходы между уроками")
    expect(transitions.get_by_role("link", name=re.compile("Предыдущий"))).to_have_count(0)
    transitions.get_by_role("link", name=re.compile("Следующий урок")).click()
    expect(student).to_have_url(re.compile(f"/lessons/{SECOND_ID}$"))
    expect(student.get_by_role("heading", level=1, name=SECOND)).to_be_visible()
    article = student.get_by_role("article")
    expect(article.locator("pre")).to_have_count(2)
    expect(article.locator("pre").first).to_contain_text("CREATE PUBLICATION")
    expect(article).not_to_contain_text("<pre>")
    expect(active).to_have_text(SECOND)
    transitions.get_by_role("link", name=re.compile("Предыдущий урок")).click()
    expect(student).to_have_url(re.compile(f"/lessons/{FIRST_ID}$"))
    expect(active).to_have_text(FIRST)


@pytest.mark.integration
def test_missing_lesson(student):
    student.goto(f"/lessons/{uuid4()}")
    main = student.get_by_role("main")
    expect(main.get_by_role("alert")).to_have_text("Материал не найден.")
    expect(student.get_by_role("article")).to_have_count(0)


@pytest.mark.mocked
@pytest.mark.parametrize(
    ("status", "message"),
    [
        (403, "У вас нет доступа к этому материалу."),
        (404, "Материал не найден."),
        (500, "Не удалось загрузить материал. Попробуйте ещё раз."),
        (None, "Не удалось связаться с сервером."),
    ],
)
def test_lesson_error_and_retry(student, status, message):
    def fail(route):
        if status is None:
            route.abort("failed")
        else:
            route.fulfill(status=status, json={"status": status})

    endpoint = f"**/api/lessons/{FIRST_ID}"
    student.route(endpoint, fail)
    student.goto(f"/lessons/{FIRST_ID}")
    main = student.get_by_role("main")
    expect(main.get_by_role("alert")).to_have_text(message)
    expect(student.get_by_role("article")).to_have_count(0)
    student.unroute(endpoint, fail)
    student.get_by_role("button", name="Повторить").click()
    expect(student.get_by_role("heading", level=1, name=FIRST)).to_be_visible()


@pytest.mark.mocked
def test_progress_save_error_and_retry(student):
    enroll(student)
    student.goto(f"/lessons/{FIRST_ID}")
    article = student.get_by_role("article")
    finish = article.get_by_role("button", name="Завершить урок")
    endpoint = f"**/api/me/lessons/{FIRST_ID}/progress"
    student.route(endpoint, lambda route: route.fulfill(status=500, json={}))
    finish.click()
    expect(article.get_by_role("alert")).to_have_text(
        "Не удалось сохранить прогресс. Попробуйте ещё раз."
    )
    expect(finish).to_be_enabled()
    expect(article.get_by_text("Урок завершён", exact=True)).to_have_count(0)
    student.unroute(endpoint)
    finish.click()
    expect(article.get_by_text("Урок завершён", exact=True)).to_be_visible()


@pytest.mark.mocked
@pytest.mark.parametrize("failure_status", [500, 503, None], ids=["http-500", "http-503", "network"])
def test_enrolled_progress_failure_never_offers_enrollment(student, failure_status):
    """Progress errors must not masquerade as an absent enrollment."""
    student.route(
        "**/api/me/enrollments",
        lambda route: route.fulfill(json=[{
            "courseId": COURSE_ID,
            "courseTitle": COURSE,
            "enrolledAt": "2026-12-19T00:00:00Z",
        }]),
    )

    endpoint = f"**/api/me/courses/{COURSE_ID}/progress"
    responses = {"count": 0}

    def mock_progress(route):
        responses["count"] += 1
        if responses["count"] == 1:
            if failure_status is None:
                route.abort("failed")
            else:
                route.fulfill(status=failure_status, json={"status": failure_status})
        else:
            route.fulfill(json={
                "courseId": COURSE_ID,
                "completedLessons": 1,
                "totalLessons": 4,
                "progressPercent": 25,
            })

    student.route(endpoint, mock_progress)
    student.goto(f"/courses/{COURSE_ID}")
    message = student.get_by_text("Запись на курс сохранена, но не удалось загрузить прогресс.", exact=False)
    expect(message).to_be_visible()
    expect(student.get_by_role("button", name="Начать обучение")).to_have_count(0)

    with student.expect_response(re.compile(rf"/api/me/courses/{COURSE_ID}/progress$")) as response:
        student.get_by_role("button", name="Повторить загрузку").click()
    assert response.value.status == 200
    expect(message).to_have_count(0)
    expect(student.get_by_role("button", name="Начать обучение")).to_have_count(0)
    assert responses["count"] == 2


@pytest.mark.mocked
def test_enrollment_lookup_failure_never_offers_enrollment(student):
    """A failed enrollment lookup stays unknown until a retry succeeds."""
    endpoint = "**/api/me/enrollments"
    responses = {"count": 0}

    def mock_enrollments(route):
        responses["count"] += 1
        if responses["count"] == 1:
            route.fulfill(status=500, json={"status": 500})
        else:
            route.fulfill(json=[])

    student.route(endpoint, mock_enrollments)
    student.goto(f"/courses/{COURSE_ID}")

    expect(student.get_by_text("Не удалось проверить запись на курс.", exact=False)).to_be_visible()
    expect(student.get_by_role("button", name="Начать обучение")).to_have_count(0)

    student.get_by_role("button", name="Повторить проверку").click()
    expect(student.get_by_role("button", name="Начать обучение")).to_be_enabled()
    assert responses["count"] == 2


@pytest.mark.integration
def test_course_completion_button_persists(student):
    enroll(student)
    row = student.locator(f'li:has(a[href="/lessons/{FIRST_ID}"])')
    finish = row.get_by_role("button", name="Завершить", exact=True)
    expect(finish).to_be_enabled()

    finish.click()
    done = row.get_by_role("button", name="✓ Завершено", exact=True)
    expect(done).to_be_disabled()
    expect(finish).to_have_count(0)

    student.reload()
    expect(row.get_by_role("button", name="✓ Завершено", exact=True)).to_be_disabled()


@pytest.mark.mocked
def test_course_completion_button_failure_can_retry(student):
    enroll(student)
    endpoint = f"**/api/me/lessons/{FIRST_ID}/progress"
    student.route(endpoint, lambda route: route.fulfill(status=500, json={"status": 500}))

    row = student.locator(f'li:has(a[href="/lessons/{FIRST_ID}"])')
    finish = row.get_by_role("button", name="Завершить", exact=True)
    finish.click()
    expect(row.get_by_role("alert")).to_have_text(
        "Не удалось сохранить статус урока. Попробуйте ещё раз."
    )
    expect(finish).to_be_enabled()
    expect(row.get_by_role("button", name="✓ Завершено", exact=True)).to_have_count(0)

    student.unroute(endpoint)
    finish.click()
    expect(row.get_by_role("button", name="✓ Завершено", exact=True)).to_be_disabled()


@pytest.mark.mocked
def test_course_lesson_status_loading_error_can_retry(student):
    endpoint = f"**/api/me/courses/{COURSE_ID}/lessons/progress"
    student.route(endpoint, lambda route: route.fulfill(status=503, json={"status": 503}))
    enroll(student)
    expect(student.get_by_text("Не удалось загрузить статусы уроков.", exact=True)).to_be_visible()
    row = student.locator(f'li:has(a[href="/lessons/{FIRST_ID}"])')
    expect(row.get_by_role("button", name="Проверка…", exact=True)).to_be_disabled()

    student.unroute(endpoint)
    student.get_by_role("button", name="Повторить загрузку статусов").click()
    expect(row.get_by_role("button", name="Завершить", exact=True)).to_be_enabled()
