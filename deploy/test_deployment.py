"""Checks start-up and restore from a clean copy of the project."""

import base64
import http.client
import http.cookiejar
import json
import os
from pathlib import Path
import secrets
import ssl
import subprocess
from tempfile import TemporaryDirectory
import time
import urllib.error
import urllib.request


BASE_URL = "https://localhost"
VIN = "JTMHX01J5M4012345"
ROOT_CA = "/data/caddy/pki/authorities/local/root.crt"
PNG = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4"
    "z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC"
)


def run(project, *args, check=True, **kwargs):
    env = {**os.environ, "COMPOSE_PROJECT_NAME": project}
    return subprocess.run(args, env=env, check=check, **kwargs)


def compose(project, *args, **kwargs):
    return run(project, "docker", "compose", *args, **kwargs)


def check_http_redirect():
    # Compose publishes HTTP on IPv4. Preserve the public host in the request.
    conn = http.client.HTTPConnection("127.0.0.1", timeout=5)
    try:
        conn.request("GET", "/health", headers={"Host": "localhost"})
        redirect = conn.getresponse()
        assert redirect.status == 308, f"HTTP /health returned {redirect.status}, expected 308"
        location = redirect.getheader("Location")
        assert location == BASE_URL + "/health", f"Unexpected HTTPS redirect: {location!r}"
    finally:
        conn.close()


def https_client(project):
    # Wait for the local CA and both published ports before testing application routes.
    last_error = None
    for _ in range(30):
        try:
            ca = compose(project, "exec", "-T", "caddy", "cat", ROOT_CA, capture_output=True, text=True).stdout
            cookies = http.cookiejar.CookieJar()
            client = urllib.request.build_opener(
                urllib.request.ProxyHandler({}),
                urllib.request.HTTPSHandler(context=ssl.create_default_context(cadata=ca)),
                urllib.request.HTTPCookieProcessor(cookies),
            )
            assert json.loads(request(client, "/health")) == {"status": "ok", "database": "ok"}
            check_http_redirect()
            return client, cookies
        except (subprocess.CalledProcessError, OSError) as error:
            last_error = error
            time.sleep(1)
    raise RuntimeError("Caddy did not become ready on HTTP and HTTPS") from last_error


def request(client, path, *, method="GET", data=None, headers=None, status=200):
    req = urllib.request.Request(BASE_URL + path, data=data, headers=headers or {}, method=method)
    try:
        response = client.open(req, timeout=5)
    except urllib.error.HTTPError as error:
        response = error
    with response:
        assert response.code == status, f"{method} {path} returned {response.code}, expected {status}"
        return response.read()


def login(client, cookies, password):
    csrf = json.loads(request(client, "/api/v1/auth/csrf"))["csrf_token"]
    user = json.loads(request(
        client, "/api/v1/auth/login", method="POST",
        data=json.dumps({"email": "falcon.admin@sijil.demo", "password": password}).encode(),
        headers={"Content-Type": "application/json", "X-CSRF-Token": csrf},
    ))
    assert next(cookie for cookie in cookies if cookie.name == "sijil_session").secure
    new_csrf = next(cookie.value for cookie in cookies if cookie.name == "sijil_csrf")
    assert new_csrf != csrf
    return user["memberships"][0]["organization_id"], new_csrf


def check_startup(client):
    page = request(client, "/")
    assert b"<title>Sijil</title>" in page
    assert VIN.encode() in request(client, f"/api/v1/vehicles/{VIN}/timeline")
    assert "paths" in json.loads(request(client, "/api/v1/openapi.json"))


def expect_backup_refusal(project, operation, directory, expected):
    result = run(project, "sh", "deploy/backup.sh", operation, directory, check=False, capture_output=True, text=True)
    assert result.returncode != 0 and expected in result.stderr, result.stderr


def main():
    # This file is created only in the clean copy and holds only test passwords.
    for path in (".env", "backups/"):
        subprocess.run(["git", "check-ignore", "-q", path], check=True)
    os.umask(0o077)
    password = secrets.token_hex(24)
    with Path(".env").open("x") as env_file:
        env_file.write(
            f"POSTGRES_PASSWORD={secrets.token_hex(24)}\n"
            f"MINIO_ROOT_PASSWORD={secrets.token_hex(24)}\n"
            f"SEED_DEMO_PASSWORD={password}\n"
            "SEED_DEMO_DATA=true\n"
        )

    prefix = f"sijil-ci-{secrets.token_hex(4)}"
    source = f"{prefix}-source"
    destination = f"{prefix}-recovered"
    try:
        with TemporaryDirectory(prefix="sijil-backup-") as workdir:
            backup = str(Path(workdir) / "snapshot")
            compose(source, "up", "--build", "-d")
            client, cookies = https_client(source)
            check_startup(client)
            org_id, csrf = login(client, cookies, password)
            documents = f"/api/v1/organizations/{org_id}/documents"
            document = json.loads(request(
                client, documents, method="POST", data=PNG, status=201,
                headers={"Content-Type": "image/png", "X-File-Name": "ci-licence.png", "X-CSRF-Token": csrf},
            ))
            file_path = f"{documents}/{document['id']}"
            assert request(client, file_path) == PNG
            print("Fresh Compose deployment and private MinIO upload verified", flush=True)

            expect_backup_refusal(source, "backup", backup, "Quiesce the source first")
            compose(source, "stop", "api", "minio")
            run(source, "sh", "deploy/backup.sh", "backup", backup)
            expect_backup_refusal(source, "restore", backup, "Use a new Compose project")

            manifest = Path(backup) / "SHA256SUMS"
            good_checksums = manifest.read_bytes()
            manifest.write_bytes(b"invalid checksum\n")
            expect_backup_refusal(destination, "restore", backup, "Backup checksum verification failed")
            manifest.write_bytes(good_checksums)

            compose(source, "down")
            run(destination, "sh", "deploy/backup.sh", "restore", backup)
            run(destination, "env", "SEED_DEMO_DATA=false", "docker", "compose", "up", "--build", "-d")
            restored, restored_cookies = https_client(destination)
            check_startup(restored)
            restored_id, _ = login(restored, restored_cookies, password)
            assert restored_id == org_id
            assert json.loads(request(restored, documents)) == [document]
            assert request(restored, file_path) == PNG
            restored_cookies.clear()
            request(restored, file_path, status=401)
            print("PostgreSQL metadata and private MinIO bytes recovered on fresh volumes", flush=True)
    finally:
        # Remove only the containers and networks of our own test projects. Volumes are kept.
        compose(destination, "down")
        compose(source, "down")


if __name__ == "__main__":
    main()
