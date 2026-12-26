# Техническая инструкция DBMS Lab: запуск, БД, API и миграции

## Содержание

1. [Архитектура и требования](#1-архитектура-и-требования)
2. [Локальный запуск через Docker Compose](#2-локальный-запуск-через-docker-compose)
3. [Работа с PostgreSQL](#3-работа-с-postgresql)
4. [REST API и авторизация](#4-rest-api-и-авторизация)
5. [Миграции Entity Framework Core](#5-миграции-entity-framework-core)
6. [Демонстрационные данные](#6-демонстрационные-данные)
7. [Диагностика](#7-диагностика)
8. [Связанная документация](#8-связанная-документация)

## 1. Архитектура и требования

**DBMS Lab** — веб-платформа для обучения PostgreSQL с клиент-серверной архитектурой.

| Компонент | Технологии | Назначение |
| --- | --- | --- |
| Frontend | Next.js, React, TypeScript, Node.js 24.21.0 | Пользовательский интерфейс |
| Backend | ASP.NET Core / .NET 10 | REST API и бизнес-логика |
| База данных | PostgreSQL 18.6 | Пользователи, курсы и результаты обучения |
| ORM | Entity Framework Core | Доступ к данным и миграции |
| Инфраструктура | Docker Compose | Сборка и запуск сервисов |

Для запуска на Windows необходимы **Git**, **Docker Desktop** с Linux-контейнерами и **Docker Compose**. Стандартные локальные порты: `3000`, `8080`, `5432`.

Для разработки вне Docker дополнительно потребуются Node.js 24, .NET SDK 10 и PostgreSQL.

## 2. Локальный запуск через Docker Compose

### 2.1. Получение исходного кода

```powershell
# Для нового рабочего каталога:
git clone https://github.com/dbms-lab-nsu/dbms-lab-platform.git
cd dbms-lab-platform
```

Если репозиторий уже существует, выполните в его корне:

```powershell
git switch main
git pull --ff-only origin main
```

Перед переключением ветки убедитесь, что нет несохранённых локальных изменений (`git status`).

### 2.2. Настройка окружения

Скопируйте шаблон конфигурации:

```powershell
Copy-Item .env.example .env
```

Проверьте значения в `.env`:

```dotenv
# PostgreSQL
POSTGRES_DB=dbms_lab
POSTGRES_USER=dbms_lab_user
POSTGRES_PASSWORD=dbms_lab_password
POSTGRES_PORT=5432

# Backend
ASPNETCORE_ENVIRONMENT=Development
BACKEND_PORT=8080
DATABASE_CONNECTION_STRING=Host=postgres;Port=5432;Database=dbms_lab;Username=dbms_lab_user;Password=dbms_lab_password

# Frontend
FRONTEND_PORT=3000

# JWT: заполнить случайным секретом длиной не менее 32 байт
JWT_KEY=

# Только для локального демонстрационного окружения
SEED_DEMO_DATA=true
```

Для генерации JWT-ключа через PowerShell:

```powershell
$bytes = New-Object byte[] 32
$rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
$rng.GetBytes($bytes)
$rng.Dispose()
[BitConverter]::ToString($bytes).Replace('-', '')
```

Вставьте полученный результат в значение `JWT_KEY`.

> **Безопасность.** Не публикуйте `.env` и реальные секреты в Git. Указанный пример пароля PostgreSQL рассчитан только на локальную разработку. Если PostgreSQL уже создан с постоянным томом данных, изменение `POSTGRES_USER` и `POSTGRES_PASSWORD` в `.env` не меняет автоматически существующие учётные данные внутри базы.

### 2.3. Сборка и запуск

Выполните из корня проекта:

```powershell
docker compose up -d --build
docker compose ps -a
```

Сервисы:

| Сервис | Назначение | Нормальное состояние |
| --- | --- | --- |
| `postgres` | База данных | `Up (healthy)` |
| `migrations` | Применение EF Core миграций | `Exited (0)` |
| `backend` | ASP.NET Core API | `Up` |
| `frontend` | Next.js | `Up` |

Сервис `backend` стартует после успешного завершения `migrations`, который, в свою очередь, ожидает готовности PostgreSQL.

### 2.4. Локальные адреса

| Назначение | URL / адрес |
| --- | --- |
| Веб-сайт | <http://localhost:3000> |
| Backend | <http://localhost:8080> |
| Health check | <http://localhost:8080/api/health> |
| Проверка соединения с БД | <http://localhost:8080/api/health/db> |
| OpenAPI (в `Development`) | <http://localhost:8080/openapi/v1.json> |
| PostgreSQL | `localhost:5432` |

Проверка:

```powershell
Invoke-RestMethod http://localhost:8080/api/health
Invoke-RestMethod http://localhost:8080/api/health/db
```

### 2.5. Остановка и повторный запуск

```powershell
docker compose down   # Останавливает сервисы, сохраняет постоянные тома
docker compose up -d  # Запускает существующие образы
```

После изменения кода пересоберите образы:

```powershell
docker compose up -d --build
```

**Не выполняйте `docker compose down -v`, если необходимо сохранить данные PostgreSQL:** ключ `-v` удаляет тома.

## 3. Работа с PostgreSQL

### 3.1. Подключение к базе

Запустите `psql` внутри контейнера:

```powershell
docker compose exec postgres sh -lc 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
```

Примеры команд в `psql`:

```sql
\dt
SELECT "Id", "Title", "Status" FROM courses LIMIT 10;
\q
```

При обращении из контейнера backend адрес базы — `postgres:5432`; с хостовой системы Windows — `localhost:5432`.

### 3.2. Основные таблицы

| Таблица | Назначение |
| --- | --- |
| `users`, `roles`, `user_roles` | Аккаунты, роли и права |
| `courses` | Учебные курсы |
| `modules` | Модули курсов |
| `topics` | Темы модулей |
| `lessons` | Содержимое уроков |
| `course_enrollments` | Записи на курсы |
| `lesson_progress` | Статусы прохождения уроков |
| `tests`, `test_questions`, `answer_options` | Тесты, вопросы и варианты |
| `test_attempts`, `test_answers` | Попытки прохождения тестов и ответы |

Учебный контент образует иерархию **курс → модуль → тема → урок**; тесты могут быть привязаны к темам.

### 3.3. Постоянное хранилище и резервное копирование

В `docker-compose.yml` используется именованный том `dbms_lab_postgres_data`, который сохраняется при обычной остановке и пересоздании контейнеров.

Для создания бинарной резервной копии на Windows без перенаправления бинарных данных через PowerShell:

```powershell
docker compose exec postgres sh -lc 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc -f /tmp/dbms-lab.dump'
docker cp dbms-lab-postgres:/tmp/dbms-lab.dump .\dbms-lab-backup.dump
```

Проверяйте возможность восстановления резервной копии на тестовой БД до выполнения опасных операций.

## 4. REST API и авторизация

Backend предоставляет HTTP API с ответами преимущественно в формате `application/json`. Для защищённых методов используется JWT:

```http
Authorization: Bearer <accessToken>
```

Основные маршруты:

| Метод | URL | Назначение |
| --- | --- | --- |
| `POST` | `/api/auth/register` | Регистрация |
| `POST` | `/api/auth/login` | Вход и выдача JWT |
| `GET` | `/api/auth/me` | Данные текущего пользователя |
| `GET` | `/api/courses` | Каталог опубликованных курсов |
| `GET` | `/api/courses/{id}` | Карточка курса |
| `GET` | `/api/courses/{id}/structure` | Модули, темы и уроки |
| `GET` | `/api/lessons/{id}` | Содержимое урока |
| `PUT` | `/api/me/enrollments/{courseId}` | Запись на курс |
| `GET` | `/api/me/courses/{courseId}/navigation` | Общий прогресс и навигация |
| `GET` | `/api/me/courses/{courseId}/progress` | Прогресс только по урокам |
| `PUT` | `/api/me/lessons/{lessonId}/progress` | Изменение статуса урока |
| `GET` | `/api/tests/{id}` | Получение теста |
| `POST` | `/api/tests/{id}/attempts` | Отправка попытки теста |
| `GET` | `/api/author/courses` | Курсы текущего автора |
| `POST` | `/api/courses` | Создание черновика курса |
| `POST` | `/api/courses/{id}/publish` | Публикация курса |

### 4.1. Пример публичного запроса

```powershell
Invoke-RestMethod -Uri 'http://localhost:8080/api/courses?page=1&pageSize=20'
```

### 4.2. Пример авторизованного запроса

```powershell
$login = Invoke-RestMethod `
    -Method Post `
    -Uri 'http://localhost:8080/api/auth/login' `
    -ContentType 'application/json' `
    -Body (@{ email = 'test@example.com'; password = '<ваш пароль>' } | ConvertTo-Json)

$headers = @{ Authorization = "Bearer $($login.accessToken)" }
Invoke-RestMethod -Uri 'http://localhost:8080/api/auth/me' -Headers $headers
```

Для создания и редактирования курсов требуется роль `Author`; обычный зарегистрированный пользователь получает роль `Student`.

Стандартные коды ответов: `200` — успех, `201` — создано, `400` — неверные данные, `401` — требуется авторизация, `403` — недостаточно прав, `404` — не найдено, `409` — конфликт состояния, `500`/`503` — ошибка сервера или временная недоступность.

> Не путайте два показателя: `/progress` считает **только уроки** (обратная совместимость), а `/navigation` учитывает **уроки и тесты**.

## 5. Миграции Entity Framework Core

Миграции хранятся в `backend/DBMSLab.Api/Migrations/`. Они описывают изменения схемы базы данных и применяются последовательно.

### 5.1. Автоматическое применение

При запуске Compose сервис `migrations` выполняет `dotnet ef database update`. Отдельное ручное применение при обычном старте через Docker не требуется.

```powershell
docker compose logs migrations
```

Корректный результат — завершение контейнера миграций с кодом `0`.

### 5.2. Создание новой миграции

Для этой операции нужен установленный **.NET SDK 10** и инструмент **`dotnet-ef`**. После изменения моделей или `AppDbContext`:

```powershell
cd backend\DBMSLab.Api
dotnet ef migrations add AddNewFeature
```

Убедитесь, что доступна строка подключения и настроен `Jwt:Key` (через переменные окружения, пользовательские секреты или другие средства конфигурации).

Внесите новые файлы из `Migrations/` в Git вместе с изменениями модели.

### 5.3. Ручное применение

При настроенном локальном .NET окружении:

```powershell
dotnet ef database update
```

При запуске приложения вне Docker строка подключения должна использовать `Host=localhost`, а не `Host=postgres`.

В Compose, из корня репозитория:

```powershell
docker compose run --rm migrations
```

EF Core отслеживает уже применённые миграции в таблице `__EFMigrationsHistory` и не выполняет их повторно.

### 5.4. Проверка

```powershell
# При установленном dotnet-ef, из backend/DBMSLab.Api:
dotnet ef migrations list

# Из корня репозитория:
docker compose logs --tail=100 migrations
```

Перед применением миграций к производственной БД необходимо сделать резервную копию и проверить миграции на тестовой базе.

## 6. Демонстрационные данные

`DemoDataSeeder` создаёт демонстрационный курс **«Отказоустойчивость и высокодоступность»** с двумя модулями, тремя темами, четырьмя уроками и одним тестом.

Сидирование доступно в окружении `Development`. Укажите в `.env`:

```dotenv
ASPNETCORE_ENVIRONMENT=Development
SEED_DEMO_DATA=true
```

Пересоздайте backend, чтобы он получил новое значение переменной окружения:

```powershell
docker compose up -d --force-recreate backend
```

Процедура идемпотентна: повторный запуск не создаёт дубликат демонстрационного курса.

## 7. Диагностика

Состояние контейнеров:

```powershell
docker compose ps -a
```

Журналы:

```powershell
docker compose logs --tail=100 backend
docker compose logs --tail=100 frontend
docker compose logs --tail=100 postgres
docker compose logs --tail=100 migrations
```

| Проблема | Проверка |
| --- | --- |
| Frontend не собирается | Ошибки ESLint/TypeScript в `docker compose build frontend` |
| Backend не запускается | `JWT_KEY`, строка подключения, журнал backend |
| PostgreSQL недоступен | Статус `healthy`, лог PostgreSQL, порт и пароль |
| Миграции упали | Логи `migrations`, актуальность модели и схемы |
| В каталоге нет курсов | Опубликован ли курс и запущен ли `DemoDataSeeder` |
| API возвращает `401`/`403` | JWT, роль пользователя и права доступа |

## 8. Связанная документация

- [API учебного контента](CONTENT_API.md)
- [API курсов автора](AUTHOR_COURSES_API.md)
- [Запись на курсы и прогресс](ENROLLMENTS_PROGRESS_API.md)
- [Навигация обучающегося](LEARNING_NAVIGATION.md)
- [Сидирование демонстрационных данных](SEED_DEMO_DATA.md)
- [Краткая пользовательская инструкция](USER_GUIDE.md)

Исходный код: <https://github.com/dbms-lab-nsu/dbms-lab-platform>.
