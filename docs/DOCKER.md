# Общее Docker-окружение

## Фактическая архитектура

Аудит основан на исходниках и конфигурации, а не на предполагаемой будущей микросервисной архитектуре. Сейчас API — один процесс; брокеров и отдельных сервисов лабораторных работ нет.

| Компонент | Расположение | Сборка / запуск | Внутренний порт | Зависимости | Настройки | Готовность |
|---|---|---|---|---|---|---|
| PostgreSQL | `docker-compose.yml` | `postgres:18.6-alpine` | 5432 | нет | `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD` | Запуск, health, DNS/SQL и сохранение данных проверены |
| API | [Program.cs](../backend/DBMSLab.Api/Program.cs), [Dockerfile](../backend/DBMSLab.Api/Dockerfile) | .NET 10, restore/publish; `dotnet DBMSLab.Api.dll` | 8080 | PostgreSQL, применённая схема | `DATABASE_CONNECTION_STRING`, `Jwt__Key`, `ASPNETCORE_URLS`, `ASPNETCORE_ENVIRONMENT` | Реализованы health, DB health, register/login/me; проверка заблокирована загрузкой SDK |
| Миграция (инфраструктурная задача) | [Migrations](../backend/DBMSLab.Api/Migrations), `services.migrate` | build-stage существующего API; EF CLI 10.0.13 | нет | healthy PostgreSQL | те же подключение и JWT (Program.cs нужен EF CLI) | Настроена на существующую миграцию и seed ролей; выполнение заблокировано сборкой SDK |
| Frontend | [page.tsx](../frontend/src/app/page.tsx), [Dockerfile](../frontend/Dockerfile) | Next.js 16.4 / React 19.3; `npm run build`, `npm start` | 3000 | API — архитектурная зависимость, запросов на странице пока нет | `NEXT_PUBLIC_API_URL` читается исходником при сборке | Стартовая страница; профиль `frontend`; сборка остановилась на сетевой ошибке npm |

По умолчанию запускаются `postgres`, одноразовый `migrate`, затем `backend`. Профиль frontend выделен из-за незавершённой интеграции настроек сборки; это не заглушка. Исходное дерево Git было чистым. Среди изученных отслеживаемых настроек найдены демонстрационные пароли, реальных секретов не выявлено; это не аудит всей истории Git.

## Первый запуск

Нужны Docker Engine с Compose v2.20+ (поддержка `up --wait`), доступ к Docker daemon, реестрам образов и NuGet. Для проверки нужен Python 3.10+; локальные .NET/Node для Compose не требуются. Команды ниже выполняются из корня в bash; в PowerShell отредактируйте `.env` вручную.

```bash
cp .env.example .env
python3 - <<'PY'
from pathlib import Path
import secrets
p = Path('.env')
s = p.read_text().replace('POSTGRES_PASSWORD=replace_with_local_password', 'POSTGRES_PASSWORD=' + secrets.token_hex(24))
s = s.replace('JWT_KEY=\n', 'JWT_KEY=' + secrets.token_hex(32) + '\n')
p.write_text(s)
p.chmod(0o600)
PY
docker compose config --quiet
docker compose up -d --build --wait --wait-timeout 180
docker compose ps -a
```

Не копируйте пример поверх уже настроенного `.env`. Скрипт генерации предназначен для первого запуска на новой БД. Простой пароль без `;` удобен для строки Npgsql; пример генерирует hex. Настройки `.env` — подстановки Compose. Только перечисленные в `environment` параметры получает процесс; JWT_KEY передаётся как `Jwt__Key`, строка подключения собирается из POSTGRES_* с DNS `postgres:5432`. Изменение хостового POSTGRES_PORT не меняет этот внутренний адрес. `ConnectionStrings__Default` в коде имеет приоритет над DATABASE_CONNECTION_STRING; Compose его намеренно не передаёт.

Доступ с хоста: API `http://localhost:8080/api/health`, проверка БД `http://localhost:8080/api/health/db`, OpenAPI `http://localhost:8080/openapi/v1.json` только в Development. PostgreSQL опубликован на `127.0.0.1:5432` для локальной работы с EF и SQL. При конфликте портов поменяйте BACKEND_PORT/POSTGRES_PORT в `.env`; пересборка не нужна. Все публикации привязаны к loopback. API внутри сети — `http://backend:8080`.

Frontend можно отдельно попробовать командой `docker compose --profile frontend up -d --build --wait --wait-timeout 180`. Его адрес по умолчанию `http://localhost:3000`. Браузер не разрешает Docker DNS `backend`. Страница сейчас выводит адрес, но не обращается к API. `NEXT_PUBLIC_API_URL` в Next.js встраивается при сборке; исходный Dockerfile не объявляет ARG/ENV для него. Поэтому передача этого параметра в runtime не исправляет адрес. Compose не обещает поддержку такой настройки: по умолчанию страница собирается с fallback `http://localhost:8080`. Для другого адреса разработчик должен добавить build ARG перед `npm run build`, либо реализовать runtime endpoint/config. CORS API сейчас жёстко разрешает только `http://localhost:3000`; смена FRONTEND_PORT потребует конфигурируемого списка origins в API.

## Управление и миграции

```bash
docker compose ps -a
docker compose logs --tail 100 backend migrate postgres
docker compose logs -f backend
docker compose stop
# Продолжить с прежними данными:
docker compose up -d --wait --wait-timeout 180
# Удалить контейнеры/сеть, сохранив named volume:
docker compose down
# Независимая сборка и пересоздание API:
docker compose build backend
docker compose up -d --no-deps --force-recreate --wait --wait-timeout 120 backend
```

`migrate` ждёт PostgreSQL и применяет существующие EF-миграции. API ждёт успешного завершения `migrate`; при ошибке схема не считается готовой. EF ведёт историю миграций, повторное применение идемпотентно. Seed ролей содержится в миграции. Автоматического отката нет. Build-stage SDK используется только задачей миграций; runtime API остаётся исходным. EF CLI устанавливается фиксированной версией в контейнере миграции; первый запуск требует NuGet. В дальнейшем разработчику стоит выпускать migration bundle при сборке, чтобы исключить сетевую установку CLI при запуске.

После изменения миграций:

```bash
docker compose build migrate backend
docker compose up -d --wait --wait-timeout 120 postgres
docker compose run --rm migrate
docker compose up -d --no-deps --force-recreate --wait --wait-timeout 120 backend
```

Не выполняйте одновременно несколько миграционных запусков вручную. Успешная `/api/health/db` проверяет соединение, а не наличие таблиц: схему проверяют миграция и функциональная проверка регистрации. `depends_on` управляет первоначальным запуском, но не восстанавливает зависимости автоматически. Healthcheck API выполняет HTTP через bash `/dev/tcp`, без предположения о наличии curl в ASP.NET image. Healthcheck frontend использует встроенный Node fetch. Перезапуск политики `unless-stopped` происходит при выходе процесса, а не из-за unhealthy; восстановление DB-соединений проверяет скрипт, общей гарантии retry всех операций приложение пока не предоставляет.

**Полное удаление тестовых данных** выполняет только проверочный скрипт для собственного случайного имени проекта. Ручной пример для специально созданного одноразового проекта:

```bash
# ВНИМАНИЕ: уничтожает данные только проекта dbmslab-disposable.
docker compose -p dbmslab-disposable down --volumes --remove-orphans
```

Не применяйте `down --volumes` к рабочему проекту. Имя проекта должно совпадать с именем при запуске. Существующий volume `dbms_lab_postgres_data` сохранён в конфигурации; изменение имени проекта создаёт отдельные данные. При обновлении существующей установки не меняйте имя проекта случайно. Смена POSTGRES_PASSWORD в `.env` не меняет пароль уже инициализированной БД: менять его надо SQL-командой с согласованным обновлением конфигурации, либо использовать новый тестовый проект.

## Диагностика

`docker compose config --quiet` валидирует без вывода паролей. Не прикладывайте полный `docker compose config` или `docker inspect` к публичным отчётам. При ошибке сборки проверьте доступ к registry/NuGet/npm, наличие тегов образов, версий пакетов и контекст Dockerfile. Код и закреплённые версии не заменяйте произвольно ради успешного запуска.

Если API не стартует, смотрите `logs migrate backend` и `ps -a`: JWT должен содержать минимум 32 UTF-8 байта, миграция должна завершиться кодом 0. Если postgres unhealthy — `logs postgres`, свободное место и соответствие учётных данных существующему volume. Если соединение идёт на localhost из контейнера — это неверный адрес БД; используйте `postgres:5432`. Ошибка регистрации при живом health endpoint часто означает неприменённую схему. `connection refused` с хоста: проверьте опубликованный порт и состояние API. Не заменяйте ожидание готовности фиксированным sleep.

## Аудит Dockerfile и контракт разработчиков

[API Dockerfile](../backend/DBMSLab.Api/Dockerfile): контекст `backend/DBMSLab.Api`, `COPY *.csproj` и отдельный restore соответствуют проекту и используют кеш; multi-stage уже исключает SDK из runtime. Команда запуска exec-form корректна для сигналов. Нет packages.lock.json / locked restore; теги базовых образов плавающие в пределах 10.0. Процесс по умолчанию root — разработчику добавить `USER $APP_UID` после проверки прав. Предлагается `publish --no-restore` и фиксация digest/lock-файла. Файл `.nvmrc` сейчас содержит JSON настроек SDK вместо версии Node; это отдельная ошибка локальной настройки разработчиков, Docker его не использует. Корневой global.json не входит в контекст; фактический SDK выбирает образ, а не global.json. Runtime не включает curl: проверка Compose использует bash, наличие которого нужно сохранять либо заменить проверку при смене базового образа.

[Frontend Dockerfile](../frontend/Dockerfile): контекст `frontend`, manifest COPY корректен, package-lock.json существует. Вместо `npm install` требуется `npm ci` для строгой установки по lock. Multi-stage есть, но runner копирует все node_modules вместе с devDependencies; разработчику перейти на Next standalone и минимальный runtime, добавить непривилегированного пользователя. `npm start` запускает Next, но прямой exec node предпочтительнее для прозрачной обработки сигналов. Нет контракта build-time API URL (минимальная доработка: ARG/ENV в builder); runtime env эту проблему не решает. [layout.tsx](../frontend/src/app/layout.tsx) использует next/font/google и требует загрузки шрифтов при сборке; для автономной сборки нужны локальные шрифты. Опции [next.config.ts](../frontend/next.config.ts) должен подтвердить разработчик своей закреплённой версией Next. Dockerfile приложений в рамках этой задачи не переписывались.

Инфраструктурные исправления: убраны container_name, отсутствующий init bind-mount, дублированная строка подключения и неработающая runtime-переменная frontend; добавлены миграция, готовность и изоляция данных. Для обоих контекстов расширены `.dockerignore`: локальные env, ключи, secrets, артефакты и зависимости исключаются. `.gitignore` сохраняет `.env.example`, но игнорирует локальные варианты и результаты проверок.

Единый контракт нового сервиса:

- Разработчик предоставляет рабочий Dockerfile, lock-файлы, минимальный runtime с непривилегированным пользователем и `.dockerignore`. Секреты передаются при запуске, не через COPY, ARG или слои образа.
- Документирует реальные переменные, внутренний порт и слушает на `0.0.0.0`, пишет логи в stdout/stderr, корректно обрабатывает SIGTERM и завершает запросы. Команда запуска должна передавать сигналы процессу приложения.
- Предоставляет реальные liveness/readiness возможности и доступную команду проверки. Readiness проверяет необходимые зависимости; клиентам нужны timeout и retry/reconnect, порядок запуска этого не заменяет.
- Миграции версионируются и выполняются отдельной задачей до старта зависимого сервиса. Нельзя автоматически подменять их EnsureCreated или SQL-заглушкой.
- В Compose добавляются build context, явное environment, DNS-адреса зависимостей и только необходимые публикации; без container_name и глобальных имён volumes. Затем расширяется изолированный функциональный сценарий и таблица компонентов.

## Воспроизводимая проверка и CI

```bash
python3 scripts/check-compose.py
# Только доступная инфраструктурная часть при блокере сборки приложений:
python3 scripts/check-compose.py --postgres-only
```

Скрипт использует только стандартную библиотеку Python и существующий Compose. Генерирует временный env с mode 0600, отдельное случайное имя `dbmslab-check-*`, порты хоста назначаются Docker автоматически. Не читает локальный `.env`, фиксирует тестовые подстановки независимо от пользовательских значений, отключает опциональный профиль frontend. Выполняет config --quiet, build backend/migrate (по умолчанию лимит 600 секунд, переопределяется `--build-timeout`, например `python3 scripts/check-compose.py --build-timeout 900`), up с ограниченным ожиданием, health/DB health, register/login/me с ролью Student, независимую пересборку/пересоздание API, SQL-проверку сохранения данных после пересоздания PostgreSQL и повторный запрос API. При ошибке собирает статусы и последние логи. В finally удаляет только контейнеры, сеть и volume своего проекта. Образы и общий build cache не удаляются.

Режим `--postgres-only` проверяет запуск PostgreSQL, SQL-запрос из второго контейнера по DNS `postgres` с аутентификацией и сохранение таблицы после пересоздания БД; он не выдаёт API и миграции за проверенные.

Диагностика записывается в игнорируемый `test-results/<имя проекта>/commands.log`; сгенерированные пароль и JWT-ключ маскируются. Регистрационные данные/токен не выводятся. При принудительном завершении процесса или отключении daemon finally может не выполниться: найдите точное имя проекта в начале вывода и удалите только его ресурсы командой `docker compose -p ИМЯ down --volumes --remove-orphans` с той же временной конфигурацией. Например, для аварийной очистки без сохранившегося env можно передать демонстрационные подстановки `POSTGRES_PASSWORD=cleanup JWT_KEY=cleanup docker compose -p dbmslab-check-0123456789ab down --volumes --remove-orphans`.

Существующий [.github/workflows/api-tests.yml](../.github/workflows/api-tests.yml) запускал только health API, без схемы, очистки и изоляции проекта. Подключать новую интеграционную проверку следует после успешной проверки доступности закреплённых образов/пакетов: checkout, setup-python 3.12, `python3 scripts/check-compose.py`, upload-artifact для `test-results/` с `if: failure()`. Deployment, публикация образов и VPS не добавляются.


## Результаты проверки в рабочей среде (7 ноября 2026)

| Проверка | Результат |
|---|---|
| Git до изменений | Чистый; пользовательские изменения не отменялись |
| Compose config --quiet, включая профиль frontend | Успешно, значения секретов не выводились |
| Python compile, CLI --help, git diff --check | Успешно |
| Git ignore локальных env и ключей, сохранение `.env.example` | Успешно |
| `python3 scripts/check-compose.py --postgres-only` | Успешно: PostgreSQL 18.6 healthy, аутентифицированный SQL из второго контейнера по DNS, запись 42 сохранилась после force-recreate |
| Полный `python3 scripts/check-compose.py` | Остановлен лимитом 600 секунд при загрузке `mcr.microsoft.com/dotnet/sdk:10.0`: крупнейший слой загрузился примерно на 20 из 194 МБ; компиляция не началась |
| Существующий frontend Dockerfile | Node-образ получен; `npm install` завершился ETIMEDOUT при загрузке `typed-array-length-1.0.8.tgz` с registry.npmjs.org; до Next build не дошёл |
| `python3 scripts/check-compose.py --build-timeout 30` | Ожидаемый ненулевой выход: проверено сохранение частичного build-лога, сбор статусов/логов и очистка после таймаута |
| EF-миграция, HTTP/JWT API, независимая пересборка API, frontend runtime | Не проверены из-за сетевых блокеров сборки |
| Очистка | Тестовые контейнеры, сети и volumes удалены; исходные volumes не затрагивались |

Локальные артефакты успешного DB-сценария: `test-results/dbmslab-check-b7864f0bd6c7/commands.log`; обработка таймаута: `test-results/dbmslab-check-d3b03e4ec6a2/commands.log`. Артефакты игнорируются Git и не входят в поставляемую конфигурацию. Сборки выполнялись с доступом к Docker вне файловой песочницы; повторная попытка была ограничена временем, сетевой блокер не скрыт заменой версий или сервисов.

Анализ, аудит/стандарты контейнеризации, управление конфигурацией и документация выполнены. Общее Compose-окружение и подготовка CI реализованы, но полная проверка приложений частичная. Сборка и запуск API/миграции, независимая пересборка API и frontend runtime заблокированы сетью. После восстановления доступа к MCR/npm требуется повторить полный скрипт; успешный YAML сам по себе не подтверждает интеграцию.
