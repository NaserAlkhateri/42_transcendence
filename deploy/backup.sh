#!/bin/sh
set -eu
umask 077

fail() {
    printf '%s\n' "$1" >&2
    exit 1
}

[ "$#" -eq 2 ] || fail "Usage: sh deploy/backup.sh backup|restore DIRECTORY"

case "$1" in
    backup)
        docker compose config --quiet
        [ -n "$(docker compose ps --all --quiet minio)" ] || fail "Start the source stack before taking a backup."
        running=$(docker compose ps --status running --status restarting --status paused --services api init minio)
        [ -z "$running" ] || fail "Quiesce the source first: stop api and minio, and wait for init to exit."

        mkdir -- "$2"
        docker compose exec -T db pg_dump -U sijil -d sijil --format=custom > "$2/postgres.dump"
        docker compose run --rm -T --no-deps --entrypoint tar minio -czf - -C /data . > "$2/minio.tar.gz"
        (
            cd -- "$2"
            shasum -a 256 postgres.dump minio.tar.gz > SHA256SUMS
        )
        printf 'Backup saved to %s\n' "$2"
        ;;
    restore)
        project=${COMPOSE_PROJECT_NAME:?Set COMPOSE_PROJECT_NAME to a new project for restoration}
        docker compose config --quiet
        (
            cd -- "$2"
            test -s postgres.dump && test -s minio.tar.gz && test -s SHA256SUMS
        ) || fail "The backup is incomplete."
        (
            cd -- "$2"
            shasum -a 256 postgres.dump minio.tar.gz | cmp -s - SHA256SUMS
        ) || fail "Backup checksum verification failed."

        db_image=$(docker compose config --images db)
        lock=$(docker create --name "$project-restore-lock" "$db_image" true)
        trap 'docker rm "$lock" >/dev/null' EXIT
        trap 'exit 1' HUP INT TERM

        volumes=$(docker volume ls --quiet --filter "label=com.docker.compose.project=$project")
        containers=$(docker compose ps --all --quiet)
        [ -z "$volumes$containers" ] || fail "Use a new Compose project without existing volumes or containers."

        docker compose up -d --wait --wait-timeout 120 db
        docker compose run --rm -T --no-deps --entrypoint sh minio -ec '
            if [ -n "$(ls -A /data)" ]; then
                printf "The MinIO destination volume must be empty.\n" >&2
                exit 1
            fi
            exec tar -xzf - -C /data
        ' < "$2/minio.tar.gz"
        docker compose exec -T db pg_restore -U sijil -d sijil --single-transaction --no-owner --no-acl < "$2/postgres.dump"
        printf 'Backup restored to project %s. Start it with SEED_DEMO_DATA=false.\n' "$project"
        ;;
    *) fail "Usage: sh deploy/backup.sh backup|restore DIRECTORY" ;;
esac
