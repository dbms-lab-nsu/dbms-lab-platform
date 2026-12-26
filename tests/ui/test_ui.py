import json
import re
from uuid import uuid4

import pytest
from playwright.sync_api import expect


PAGES = [
    ("/", "DBMS Lab"),
    ("/courses", "Каталог курсов"),
    ("/login", "Вход"),
    ("/register", "Регистрация"),
    ("/profile", "Личный кабинет"),
]


@pytest.mark.parametrize(("path", "heading"), PAGES)
def test_page_content(page, path, heading):
    response = page.goto(path)
    assert response is not None
    assert response.status == 200
    expect(page).to_have_title("DBMS Lab")
    main = page.get_by_role("main")
    expect(main).to_be_visible()
    expect(main.get_by_role("heading", level=1, name=heading, exact=True)).to_be_visible()
    if path in ("/login", "/register"):
        expect(main.get_by_label("Email", exact=True)).to_be_visible()
        expect(main.get_by_label("Пароль", exact=True)).to_be_visible()
        if path == "/register":
            expect(main.get_by_label("Имя", exact=True)).to_be_visible()
            expect(main.get_by_label("Фамилия", exact=True)).to_be_visible()
        name = "Войти" if path == "/login" else "Зарегистрироваться"
        expect(main.get_by_role("button", name=name, exact=True)).to_be_enabled()
    elif path == "/":
        catalog = main.get_by_role("link", name="Перейти к каталогу курсов")
        expect(catalog).to_be_visible()
        expect(catalog).to_have_attribute("href", "/courses")
    elif path == "/courses":
        courses = main.locator('a[href^="/courses/"]')
        empty = main.get_by_text("Курсы пока не опубликованы", exact=True)
        expect(courses.first.or_(empty)).to_be_visible()
    elif path == "/profile":
        login = main.get_by_role("link", name="Войдите", exact=True)
        expect(login).to_be_visible()
        expect(login).to_have_attribute("href", "/login")
    expect(page.get_by_role("link", name="DBMS Lab", exact=True)).to_be_visible()


def test_guest_navigation(page, viewport_width):
    page.goto("/")
    header = page.get_by_role("banner")
    toggle = page.get_by_role("button", name="Toggle menu")
    mobile = viewport_width != 1440
    if mobile:
        expect(toggle).to_be_visible()
    else:
        expect(toggle).to_be_hidden()

    for path, heading in PAGES[1:4]:
        if mobile:
            toggle.click()
        link = header.get_by_role("link", name=heading, exact=True).locator("visible=true")
        expect(link).to_be_visible()
        expect(header.get_by_role("link", name="Личный кабинет", exact=True)).to_have_count(0)
        link.click()
        expect(page).to_have_url(re.compile(re.escape(path) + "$"))
        expect(page.get_by_role("heading", name=heading, exact=True)).to_be_visible()
        if mobile:
            expect(header.get_by_role("link", name="Главная", exact=True)).to_be_hidden()

    if mobile:
        toggle.click()
        header.get_by_role("link", name="Главная", exact=True).locator("visible=true").click()
        expect(header.get_by_role("link", name="Главная", exact=True)).to_be_hidden()
    else:
        header.get_by_role("link", name="DBMS Lab", exact=True).click()
    expect(page.get_by_role("heading", name="DBMS Lab", exact=True)).to_be_visible()


def fill_registration(page, email, password):
    page.get_by_label("Email", exact=True).fill(email)
    page.get_by_label("Имя", exact=True).fill("UI")
    page.get_by_label("Фамилия", exact=True).fill("Student")
    page.get_by_label("Пароль", exact=True).fill(password)
    page.get_by_role("button", name="Зарегистрироваться", exact=True).click()


def submit_login(page, email, password):
    page.get_by_label("Email", exact=True).fill(email)
    page.get_by_label("Пароль", exact=True).fill(password)
    page.get_by_role("button", name="Войти", exact=True).click()


def open_mobile_menu(page, viewport_width):
    if viewport_width != 1440:
        page.get_by_role("button", name="Toggle menu").click()


@pytest.mark.integration
def test_registration_and_session_lifecycle(page, viewport_width):
    email = f"ui-{uuid4()}@example.com"
    password = "Password123!"
    main = page.get_by_role("main")
    header = page.get_by_role("banner")
    logout = header.get_by_role("button", name="Выйти", exact=True).locator("visible=true")

    page.goto("/register")
    fill_registration(page, email, password)
    expect(main.get_by_text("Аккаунт создан. Теперь можно войти.")).to_be_visible()

    page.goto("/register")
    fill_registration(page, email, password)
    expect(main.get_by_text("Пользователь с таким email уже существует.")).to_be_visible()

    page.goto("/login")
    submit_login(page, email, "WrongPassword123!")
    expect(main.get_by_text("Неверный email или пароль.")).to_be_visible()
    expect(page).to_have_url(re.compile(r"/login$"))
    expect(logout).to_have_count(0)

    submit_login(page, email, password)
    expect(page).to_have_url(re.compile(r"/profile$"))
    open_mobile_menu(page, viewport_width)
    expect(logout).to_be_visible()

    page.reload()
    open_mobile_menu(page, viewport_width)
    expect(logout).to_be_visible()

    logout.click()
    page.reload()
    open_mobile_menu(page, viewport_width)
    expect(header.get_by_role("link", name="Вход", exact=True).locator("visible=true")).to_be_visible()
    expect(logout).to_have_count(0)

    page.goto("/login")
    submit_login(page, email, password)
    expect(page).to_have_url(re.compile(r"/profile$"))
    open_mobile_menu(page, viewport_width)
    expect(header.get_by_role(
        "link", name="Личный кабинет", exact=True
    ).locator("visible=true")).to_be_visible()
    expect(logout).to_be_visible()


@pytest.mark.mocked
@pytest.mark.parametrize(
    ("status", "payload", "message"),
    [
        (401, {"title": "Request failed"}, "Неверный email или пароль."),
        (400, {"title": "Request failed"}, "Не удалось выполнить вход. Проверьте введённые данные."),
        (403, {}, "Не удалось выполнить вход. Попробуйте позже."),
        (404, {}, "Не удалось выполнить вход. Попробуйте позже."),
        (403, {"title": "Request failed"}, "Не удалось выполнить вход. Попробуйте позже."),
        (404, {"title": "Request failed"}, "Не удалось выполнить вход. Попробуйте позже."),
        (403, {"title": "Доступ запрещён"}, "Не удалось выполнить вход. Попробуйте позже."),
        (404, {"title": "Ресурс не найден"}, "Не удалось выполнить вход. Попробуйте позже."),
        (500, {"message": "Ошибка сервиса"}, "Не удалось выполнить вход. Попробуйте позже."),
        (500, {"error": "Сервис недоступен"}, "Не удалось выполнить вход. Попробуйте позже."),
        (429, {"title": "Request failed"}, "Слишком много попыток входа. Попробуйте позже."),
        (None, {}, "Сервер недоступен. Проверьте соединение и попробуйте позже."),
    ],
)
def test_login_error(page, status, payload, message):
    def respond(route):
        if status is None:
            route.abort("failed")
        else:
            route.fulfill(
                status=status,
                content_type="application/problem+json",
                body=json.dumps({"status": status, **payload}),
            )

    page.route("**/api/auth/login", respond)
    page.goto("/login")
    submit_login(page, "ui@example.com", "Password123!")
    expect(page.get_by_role("main").get_by_text(message, exact=True)).to_be_visible()
    expect(page.get_by_role("main").get_by_text("Request failed", exact=True)).to_have_count(0)
    expect(page.get_by_role("button", name="Войти", exact=True)).to_be_enabled()
    expect(page).to_have_url(re.compile(r"/login$"))
