# Sijil deployment and integration

Start with the [README setup](../README.md#instructions). Run the commands below from the repository root with the same `.env` and Compose project name used for startup.

## What starts

1. PostgreSQL, Redis, and MinIO start on the internal `data` network and pass health checks.
2. `init` applies Alembic migrations when PostgreSQL is healthy, seeds fictional data when enabled, and exits. FastAPI starts after initialization succeeds and its dependencies are healthy.
3. Caddy waits for the API health check. It serves the React build and forwards `/health` and `/api/*`, including WebSocket upgrades on `/api/v1/ws`. Only Caddy binds host ports, TCP 80 and 443. HTTP traffic redirects to HTTPS.

The startup conditions are in [`compose.yaml`](../compose.yaml). See the [Compose startup order documentation](https://docs.docker.com/compose/how-tos/startup-order/) for their behavior.

## Smoke checks

Copy the public Caddy root certificate as described in the [README](../README.md#open-the-local-https-demo). From the same shell, run the following commands.

```bash
docker compose ps -a
curl -sSI http://localhost/health
curl --cacert "$sijil_tls_dir/root.crt" --fail --silent --show-error https://localhost/health
docker compose exec -T api alembic current
```

Expect a `308` redirect to `https://localhost/health`, a verified HTTPS response with `status` and `database` both `ok`, and the current Alembic head from the [schema guide](DATABASE.md). In Chrome, visit the home page and follow both legal links in the footer. Check that the [app API](https://localhost/api/v1/docs) and [partner API](https://localhost/api/partner/v1/docs) references open from the same HTTPS origin.

## Troubleshooting and data

| Symptom | Check |
| --- | --- |
| Compose cannot reach Docker | Start Docker Desktop or the Docker daemon and repeat `docker version`. |
| `init` fails or a variable is missing | Run `docker compose config --quiet` and inspect `docker compose logs init db minio`. Check that you filled the root `.env`, including `SEED_DEMO_PASSWORD` when seeding is enabled. `init` exiting with code 0 is expected. |
| Port already in use | Free host ports 80 and 443 before starting. Compose projects still share these ports when they use the same host IP. |
| Docker reports an overlapping address pool | Set `SIJIL_PROXY_SUBNET` to an unused range. Compose uses it for the proxy network and Uvicorn uses it to identify trusted forwarded headers. |
| Browser rejects the certificate | Copy and trust the `root.crt` from this project's Caddy container. If you switched projects or recreated the Caddy volume, verify the new CA with `curl --cacert`. |
| The API fails to connect after a password change | Check `docker compose logs db init api minio`. `POSTGRES_PASSWORD` initializes the role on a fresh volume. An existing volume requires its matching password or a coordinated rotation. |
| Live updates are missing | Inspect `docker compose logs api redis caddy`. Check that the signed-in browser connects to `wss://localhost/api/v1/ws` and receives `connection.ready`. The [WebSocket contract](../contracts/websocket.asyncapi.json) defines the expected origin, session, and messages. |

`docker compose down` retains PostgreSQL, licence objects, and Caddy's local CA in named volumes. The demo seed preserves existing accounts and their passwords. Changing `SEED_DEMO_PASSWORD` affects newly seeded accounts. Setting `SEED_DEMO_DATA=false` skips seeding and leaves existing demo accounts in place. Notification read state persists in PostgreSQL. For recovery, back up PostgreSQL and MinIO together using the [recovery guide](BACKUP.md).

## Hosted HTTPS

Use a fresh database and storage volume with `SEED_DEMO_DATA=false`. Set `SIJIL_HOST` to the public DNS hostname and `SIJIL_BIND_IP` to the appropriate host interface. Point DNS to the host and make TCP 80 and 443 reachable so Caddy can obtain a certificate. Start Compose and verify `https://<hostname>/health` with the normal trust store. Keep `.env` private and provision the accounts needed for administrator-only workflows before handing the instance over.

## Team integration

1. Branch from the current `origin/main` and use the Trello card ID in the PR title. Run the [backend tests](../backend/README.md#tests) and the frontend lint, test, and build commands. Check GitHub Actions on the PR.
2. Run the smoke checks after combining changes to Compose, authentication, or the frontend. For deployment, storage, or migration changes, run the [clean-checkout recovery drill](BACKUP.md#run-the-ci-drill-locally). It uploads a fictional licence and verifies both its database metadata and MinIO bytes after restoring to separate test volumes.
3. For live features, use the [two-session timeline and notification demos](../README.md#module-notes). Verify that the seeded consumer receives the right updates and that reconnecting catches up. For storage and permissions, check that the allowed organization can download a demo licence and a different organization cannot.
4. Update the setup steps and API contract when entry points change. When a migration changes relationships, update the [database schema](DATABASE.md) to match the migrated database.
