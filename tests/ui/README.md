# UI tests with pytest

UI tests use Python, pytest, and the official pytest-playwright plugin.
Dependencies are declared in the ui group of ../pyproject.toml.
The TypeScript runner and separate UI Compose file have been removed.

## Start the application

Use the ordinary root docker-compose.yml with a local test database.
Create the repository .env from .env.example if needed and set JWT_KEY.
From the repository root:

```bash
SEED_DEMO_DATA=true docker compose up --build -d
```

Course and lesson tests require the published demo course with four lessons.
Run the backend in Development with demo data enabled.
The tests register separate student accounts and persist their progress.

Wait for http://localhost:3000/ and http://localhost:3000/api/health/db to return 200.
The second URL also checks the frontend API proxy and database connection.
The Docker build sets BACKEND_URL=http://backend:8080 before Next.js builds rewrites.
Rebuild after frontend changes; repeat test runs can use the same running stack.
The first build requires network access for packages, images, and Google Fonts.

## Install UI dependencies

From tests/ (not tests/ui/), using uv and Python 3.14 or newer:

```bash
uv sync --locked --group ui
uv run --locked --group ui playwright install chromium
```

On Linux, use playwright install --with-deps chromium if browser system libraries
are missing. Installing system packages may require administrator access.

## Run

From tests/:

```bash
# Existing API suite; no browser is required.
uv run --locked --env-file ../.env pytest api -v

# UI suite: 33 cases across desktop, 375 px, and 390 px viewports.
uv run --locked --group ui --env-file ../.env pytest ui -v

# Both suites in one pytest invocation.
uv run --locked --group ui --env-file ../.env pytest api ui -v

# See the browser while debugging.
uv run --locked --group ui --env-file ../.env pytest ui -v --headed --slowmo 200

# Select real integration or intercepted-error cases.
uv run --locked --group ui --env-file ../.env pytest ui -v -m integration
uv run --locked --group ui --env-file ../.env pytest ui -v -m mocked
```

Bare pytest still collects only api/ by default. JWT signing cases require
--run-jwt-signing; perfomance cases remain excluded unless selected explicitly.
UI_BASE_URL defaults to http://localhost:3000. Update it when FRONTEND_PORT changes.
For API tests, set API_BASE_URL when BACKEND_PORT changes.
Pytest does not start or stop services. Stop them with docker compose down from
the repository root when finished; this preserves the local database volume.

## Coverage and isolation

Each UI case gets a fresh browser context. Integration cases create a unique user
through the frontend, reject duplicate email and incorrect password, log in,
reload, log out, reload again, and log in again. Generated users remain in the
database. Use a disposable local stack, not a production or shared valuable DB.
The ordinary Compose volume is shared with local API runs; it is not isolated
from development merely by running pytest. CI jobs have separate fresh runners.

Mocked cases intercept the login request and test UI messages for 401, 403, 404,
and a failed browser request. They do not prove backend authorization or simulate
backend downtime behind the Next.js proxy, which may instead return 500/502.
Course pages and learning progress still require frontend implementation.
Existing registration, Enrollment, and Progress API tests remain the API baseline.
Mobile cases use Chromium emulation, not real devices or Safari.

## Reports and CI

To retain failure screenshots and traces plus a JUnit report:

```bash
uv run --locked --group ui --env-file ../.env pytest ui -v \
  --tracing retain-on-failure --screenshot only-on-failure \
  --output test-results/browser --junitxml=test-results/ui.xml
```

Open a saved trace with uv run --locked --group ui playwright show-trace followed
by its trace.zip path. Traces can contain test credentials and tokens.
There is no npm UI runner or built-in Playwright Test HTML report in this setup.

The UI Tests workflow runs on pull requests, pushes to main, and manual dispatch.
It installs locked UI dependencies and Chromium, starts the root Compose stack,
waits for the frontend and API proxy, and runs pytest. JUnit, failure screenshots,
traces, and service logs are uploaded for seven days. The job always attempts to
stop services and remove its disposable CI volumes. Existing API jobs are unchanged.

## Validation status

UI dependencies are included in ../uv.lock.

On 2026-12-11, the full API and UI suite was run from tests/:

```bash
uv run --offline --no-sync --env-file ../.env \
  pytest api ui -v -m '' --run-jwt-signing --tb=short
```

Result: 135 passed and 1 xfailed in 28.63 seconds, including all 33 Chromium UI
cases. The expected failure is the existing concurrent duplicate registration
issue tracked by the API suite.

This run used the existing local environment and running application stack.
It did not validate dependency installation from the lock file, a fresh Docker
build, or execution of the GitHub Actions workflow.
