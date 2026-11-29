# Sijil backup and recovery

A complete application backup pairs a PostgreSQL dump with an archive of the MinIO volume. PostgreSQL holds the licence metadata and storage keys. MinIO holds the corresponding private file bytes. Redis only carries live events, and Caddy's local CA is recreated in a fresh deployment. Keep deployment configuration and any TLS state you need to retain separately from these archives.

Run the commands from the repository root with Docker Compose v2 and `shasum` available. Keep `.env` local and use a private, encrypted location for any long-term copies. The `backups/` directory is ignored by Git and excluded from the Docker build context. Archives contain account data, credential hashes, and uploaded documents. Retain them according to the team's approved retention schedule.

## Create a backup

Schedule a maintenance window and pause any other writers. Stop the API and MinIO before copying the shared state. Keep PostgreSQL running for `pg_dump` and wait for `init` to finish.

```bash
mkdir -p backups
snapshot="backups/sijil-$(date -u +%Y%m%dT%H%M%SZ)"
docker compose stop api minio
sh deploy/backup.sh backup "$snapshot"
docker compose up -d
```

The script creates a new private directory with `postgres.dump`, `minio.tar.gz`, and `SHA256SUMS`. Keep the three files together. Resume service after the attempt and verify `/health`. Use a new directory for a retry if either archive failed to complete.

## Restore into a fresh project

Use the same application revision, PostgreSQL and MinIO versions, and MinIO root credentials as the source. Restore only archives created by the team from a trusted location. Choose a new Compose project and an unused `SIJIL_PROXY_SUBNET` if another project still owns the default network. Free the source's host port bindings before starting the recovered stack on the same IP and ports.

```bash
COMPOSE_PROJECT_NAME=sijil-recovery sh deploy/backup.sh restore "$snapshot"
COMPOSE_PROJECT_NAME=sijil-recovery SEED_DEMO_DATA=false docker compose up --build -d
```

The script verifies checksums and requires a destination with no existing containers or volumes. It restores PostgreSQL in one transaction and writes MinIO's archive into the destination volume. If the operation fails, inspect the logs and start the next attempt in a new project. Follow the [HTTPS checks in the README](../README.md#open-the-local-https-demo) using the destination's certificate. Sign in and open a known licence to confirm that metadata and file contents both recovered.

See [PostgreSQL `pg_dump`](https://www.postgresql.org/docs/16/app-pgdump.html) and [`pg_restore`](https://www.postgresql.org/docs/16/app-pgrestore.html) for the archive and restore options.

## Run the CI drill locally

From a disposable, clean checkout with no `.env`, make sure ports 80 and 443 are free and run `python3 deploy/test_deployment.py`. It creates a private demo `.env` and starts with `docker compose up --build -d`. It checks the HTTP redirect, HTTPS certificate chain, UI, API, seeded VIN, and an authenticated licence upload. Then it backs up both services, restores to fresh volumes with demo seeding disabled, and verifies the same metadata and exact file bytes through HTTPS. It also checks that the private file still requires authentication and that the script rejects an active source, a reused destination, and an invalid checksum.

The drill stops only its own Compose projects. Its test `.env` and Docker volumes remain available for local inspection. The GitHub-hosted runner discards them after the job.
