# Sijil: the whole application (PostgreSQL, Redis, MinIO, FastAPI, Caddy and the React build)
# runs in Docker Compose. `make` builds and starts all of it over HTTPS with one command.
# `make help` lists every target.

COMPOSE ?= docker compose
ENV_FILE := .env
CA_FILE := sijil-local-ca.crt

.DEFAULT_GOAL := all
.PHONY: all up down stop restart logs ps ca clean fclean re env help

all: up ## Build and start the whole stack (the same as make up)

env: ## Create .env from .env.example if needed and fill empty secrets with random values
	@sh deploy/env.sh

up: env ## Build the images, start every service and wait until the app is healthy
	$(COMPOSE) up --build --detach --wait
	@host=$$(sed -n 's/^SIJIL_HOST=//p' $(ENV_FILE) | tr -d '\r'); \
	echo; \
	echo "Sijil is running at https://$${host:-localhost}"; \
	echo "Demo accounts such as consumer@sijil.demo and admin@sijil.demo use this password"; \
	echo "(SEED_DEMO_PASSWORD in $(ENV_FILE)): $$(sed -n 's/^SEED_DEMO_PASSWORD=//p' $(ENV_FILE) | tr -d '\r')"; \
	echo "Run make ca to export the local HTTPS certificate authority for your browser."

# The targets below read compose.yaml too, and Compose refuses to read it without the
# secrets, so they also make sure .env exists first.
down: env ## Stop and remove the containers and networks (the data is kept)
	$(COMPOSE) down --remove-orphans

stop: env ## Stop the containers without removing them
	$(COMPOSE) stop

restart: env ## Restart the running services
	$(COMPOSE) restart

logs: env ## Follow the logs of every service
	$(COMPOSE) logs --follow --tail=100

ps: env ## Show the state of every service
	$(COMPOSE) ps --all

ca: env ## Copy the local HTTPS root certificate to sijil-local-ca.crt, to trust it in the browser
	$(COMPOSE) cp caddy:/data/caddy/pki/authorities/local/root.crt $(CA_FILE)
	@echo "Import $(CA_FILE) as a trusted certificate in Chrome (chrome://certificate-manager,"
	@echo "Installed by you), then reload https://localhost. README.md explains each step."

clean: env ## down, and also remove the images built for this project (the data is kept)
	$(COMPOSE) down --remove-orphans --rmi local

fclean: env ## clean, and also delete the data volumes: database, licence files and local CA (.env is kept)
	$(COMPOSE) down --remove-orphans --rmi local --volumes
	rm -f $(CA_FILE)

re: ## fclean, then build and start again from scratch
	$(MAKE) fclean
	$(MAKE) all

help: ## List the targets
	@grep -E '^[a-z]+:.*## ' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*## "} {printf "  make %-8s %s\n", $$1, $$2}'
