.PHONY: dev test lint typecheck build migrate

dev:
	docker compose up --build

test:
	cd api && pytest
	cd app && npm test

lint:
	cd app && npm run lint

typecheck:
	cd app && npm run typecheck

build:
	cd app && npm run build

migrate:
	cd api && alembic upgrade head
