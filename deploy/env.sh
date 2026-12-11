#!/bin/sh
# Prepares the root .env for `make`: copies .env.example on the first run, then fills every
# empty secret with a fresh random value. Values that are already set are never changed,
# because an existing database volume keeps the password it was created with.
# Usage (from the repository root): sh deploy/env.sh
set -eu

env_file=.env
example=.env.example
secrets="POSTGRES_PASSWORD MINIO_ROOT_PASSWORD SEED_DEMO_PASSWORD"

random_secret() {
	# 32 letters and digits: safe in .env, in shells and in URLs.
	LC_ALL=C tr -dc 'A-Za-z0-9' </dev/urandom | head -c 32
}

if [ ! -f "$env_file" ]; then
	cp "$example" "$env_file"
	echo "Created $env_file from $example."
fi

for name in $secrets; do
	if grep -q "^$name=[[:space:]]*$" "$env_file"; then
		value=$(random_secret)
		sed "s/^$name=[[:space:]]*$/$name=$value/" "$env_file" >"$env_file.tmp"
		mv "$env_file.tmp" "$env_file"
		echo "Generated a random $name in $env_file."
	elif ! grep -q "^$name=" "$env_file"; then
		printf '%s=%s\n' "$name" "$(random_secret)" >>"$env_file"
		echo "Added a random $name to $env_file."
	fi
done

chmod 600 "$env_file" 2>/dev/null || true
