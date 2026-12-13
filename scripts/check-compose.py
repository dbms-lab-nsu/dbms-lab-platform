#!/usr/bin/env python3
"""Isolated Compose integration check; Python stdlib + Docker Compose only."""
import argparse
import json
import os
from pathlib import Path
import secrets
import subprocess
import tempfile
import time
import urllib.request
import uuid

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--postgres-only', action='store_true', help='Check only database/network/persistence when application build is blocked')
parser.add_argument('--build-timeout', type=int, default=600, help='Maximum seconds per application build (default: 600)')
options = parser.parse_args()
if options.build_timeout < 1:
    parser.error('--build-timeout must be positive')

ROOT = Path(__file__).resolve().parents[1]
PROJECT = 'dbmslab-check-' + uuid.uuid4().hex[:12]
ARTIFACTS = ROOT / 'test-results' / PROJECT
ARTIFACTS.mkdir(parents=True)
password, key = secrets.token_hex(24), secrets.token_hex(32)
env = dict(os.environ, POSTGRES_DB='dbms_lab', POSTGRES_USER='dbms_lab_user',
           POSTGRES_PASSWORD=password, JWT_KEY=key, POSTGRES_PORT='0',
           DATABASE_CONNECTION_STRING=f'Host=postgres;Port=5432;Database=dbms_lab;Username=dbms_lab_user;Password={password}',
           BACKEND_PORT='0', FRONTEND_PORT='0', ASPNETCORE_ENVIRONMENT='Development',
           COMPOSE_PROFILES='', COMPOSE_FILE=str(ROOT / 'docker-compose.yml'))


def redact(value):
    return value.replace(password, '[REDACTED]').replace(key, '[REDACTED]')


with tempfile.TemporaryDirectory(prefix=PROJECT) as temporary:
    config = Path(temporary) / '.env'
    config.write_text(f'POSTGRES_PASSWORD={password}\nJWT_KEY={key}\n')
    config.chmod(0o600)
    base = ['docker', 'compose', '--env-file', str(config), '-p', PROJECT]

    def compose(*args, timeout=600):
        print('compose ' + ' '.join(args[:2]), flush=True)
        try:
            result = subprocess.run(base + list(args), cwd=ROOT, env=env, text=True,
                                    stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                                    timeout=timeout)
        except subprocess.TimeoutExpired as error:
            output = error.stdout or b''
            if isinstance(output, bytes):
                output = output.decode(errors='replace')
            with (ARTIFACTS / 'commands.log').open('a') as log:
                log.write('$ compose ' + ' '.join(args) + '\nTIMEOUT\n' + redact(output) + '\n')
            raise RuntimeError(f'compose {args[0]} timed out; see {ARTIFACTS}') from None
        with (ARTIFACTS / 'commands.log').open('a') as log:
            log.write('$ compose ' + ' '.join(args) + '\n' + redact(result.stdout) + '\n')
        if result.returncode:
            raise RuntimeError(f'compose {args[0]} failed; see {ARTIFACTS}')
        return result.stdout.strip()

    def request(path, data=None, token=None):
        headers = {'Content-Type': 'application/json'}
        if token:
            headers['Authorization'] = 'Bearer ' + token
        req = urllib.request.Request(url + path, headers=headers,
                                     data=json.dumps(data).encode() if data else None)
        with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(req, timeout=10) as response:
            return json.load(response)

    def sql(statement):
        return compose('exec', '-T', 'postgres', 'sh', '-ec',
                       'psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Atc "$1"',
                       'sh', statement)

    try:
        print(f'Checking isolated project {PROJECT}', flush=True)
        compose('config', '--quiet')
        if options.postgres_only:
            compose('up', '-d', '--wait', '--wait-timeout', '120', 'postgres', timeout=300)
            sql('CREATE TABLE infra_persistence_check (id integer PRIMARY KEY); INSERT INTO infra_persistence_check VALUES (42);')
            # A second container connects over Docker DNS and authenticates against the DB.
            client_output = compose('run', '--rm', '--no-deps', '-T', 'postgres', 'sh', '-ec',
                           'PGPASSWORD="$POSTGRES_PASSWORD" psql -h postgres -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Atc "SELECT id FROM infra_persistence_check"')
            assert '42' in client_output.splitlines()
            compose('up', '-d', '--no-deps', '--force-recreate', '--wait', '--wait-timeout', '120', 'postgres')
            assert sql('SELECT id FROM infra_persistence_check') == '42'
            print('PASS: PostgreSQL readiness, client container DNS/auth/SQL, DB persistence after recreation')
        else:
            compose('build', 'backend', 'migrations', timeout=options.build_timeout)
            compose('up', '-d', '--wait', '--wait-timeout', '180', 'backend', timeout=240)
            address = compose('port', 'backend', '8080')
            url = 'http://' + address
            assert request('/api/health')['status'] == 'OK'
            assert request('/api/health/db')['status'] == 'OK'
            email = f'{uuid.uuid4().hex}@example.test'
            account = dict(email=email, password='TestingPassword123!', firstName='CI', lastName='Check')
            request('/api/auth/register', account)
            token = request('/api/auth/login', dict(email=email, password=account['password']))['accessToken']
            assert 'Student' in request('/api/auth/me', token=token)['roles']
            compose('build', 'backend', timeout=options.build_timeout)
            compose('up', '-d', '--no-deps', '--force-recreate', '--wait', '--wait-timeout', '120', 'backend')
            url = 'http://' + compose('port', 'backend', '8080')
            assert request('/api/health/db')['status'] == 'OK'
            sql("CREATE TABLE infra_persistence_check (id integer PRIMARY KEY); INSERT INTO infra_persistence_check VALUES (42);")
            compose('up', '-d', '--no-deps', '--force-recreate', '--wait', '--wait-timeout', '120', 'postgres')
            assert sql('SELECT id FROM infra_persistence_check') == '42'
            # Database restart and reconnection: bounded retries against the actual API.
            for attempt in range(30):
                try:
                    assert request('/api/health/db')['status'] == 'OK'
                    assert 'Student' in request('/api/auth/me', token=token)['roles']
                    break
                except Exception:
                    if attempt == 29:
                        raise
                    time.sleep(1)
            print('PASS: migration, DB health, registration/login/JWT, backend rebuild/recreate, DB persistence/reconnection')
    except BaseException:
        try:
            compose('ps', '-a', timeout=30)
            compose('logs', '--no-color', '--tail', '150', timeout=30)
        except Exception as diagnostic_error:
            print(redact(str(diagnostic_error)))
        raise
    finally:
        # Only this randomly named test project; never local project data.
        compose('down', '--volumes', '--remove-orphans', timeout=60)
