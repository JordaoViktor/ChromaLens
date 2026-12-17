SHELL := /bin/bash
WEB_PORT ?= 3000
API_PORT ?= 8000

.PHONY: install dev api web test test-api test-web e2e lint typecheck build check docker-up docker-down

install:
	cd apps/api && uv sync
	cd apps/web && pnpm install

dev:
	@trap 'kill 0 2>/dev/null || true' EXIT INT TERM; \
	(cd apps/api && uv run uvicorn chromalens.main:app --host 127.0.0.1 --port $(API_PORT) --reload) & \
	(cd apps/web && API_ORIGIN=http://127.0.0.1:$(API_PORT) pnpm dev --port $(WEB_PORT)) & \
	wait

api:
	cd apps/api && uv run uvicorn chromalens.main:app --host 127.0.0.1 --port $(API_PORT)

web:
	cd apps/web && API_ORIGIN=http://127.0.0.1:$(API_PORT) pnpm dev --port $(WEB_PORT)

test: test-api test-web

test-api:
	cd apps/api && uv run pytest -q

test-web:
	cd apps/web && pnpm test

e2e:
	cd apps/web && pnpm build && pnpm test:e2e

lint:
	cd apps/api && uv run ruff check . && uv run ruff format --check .
	cd apps/web && pnpm lint

typecheck:
	cd apps/api && uv run mypy .
	cd apps/web && pnpm typecheck

build:
	cd apps/web && pnpm build

check: lint typecheck test build

docker-up:
	docker compose up --build

docker-down:
	docker compose down
