# Multi-stage build: dependencies are installed into a virtualenv, then copied into a slim runtime
# that runs as an unprivileged user. Migrations run as a separate one-off service, not at start-up.
FROM python:3.11-slim AS build
WORKDIR /build
RUN python -m venv /venv
COPY requirements.txt .
RUN /venv/bin/pip install --no-cache-dir -r requirements.txt

FROM python:3.11-slim AS runtime
ENV PATH="/venv/bin:$PATH" PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
RUN groupadd --system app && useradd --system --gid app --home /service app
WORKDIR /service
COPY --from=build /venv /venv
COPY --chown=app:app . .
USER app
EXPOSE 8000
# --proxy-headers trusts X-Forwarded-For only from FORWARDED_ALLOW_IPS (the reverse proxy network).
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port 8000 --proxy-headers --forwarded-allow-ips=\"${FORWARDED_ALLOW_IPS:-127.0.0.1}\""]
