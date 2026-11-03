"""Migration chain and model/migration drift. SQLite always; PostgreSQL when TEST_DATABASE_URL is set."""
import os
from pathlib import Path

import pytest
from alembic import command
from alembic.autogenerate import compare_metadata
from alembic.config import Config
from alembic.migration import MigrationContext
from sqlalchemy import create_engine, text

import app.models  # noqa: F401
from app.core.config import get_settings
from app.db.base import Base, include_object

API_ROOT = Path(__file__).resolve().parents[1]


def _run_chain(monkeypatch, url: str) -> None:
    monkeypatch.setenv("DATABASE_URL", url)
    get_settings.cache_clear()
    try:
        config = Config(str(API_ROOT / "alembic.ini"))
        config.set_main_option("script_location", str(API_ROOT / "alembic"))
        command.upgrade(config, "head")
        command.downgrade(config, "base")
        command.upgrade(config, "head")
        engine = create_engine(url)
        with engine.connect() as connection:
            diff = compare_metadata(MigrationContext.configure(connection, opts={"include_object": include_object}), Base.metadata)
            assert diff == [], f"models and migrations drifted: {diff}"
            assert connection.execute(text("SELECT count(*) FROM concepts")).scalar() == 16
            assert connection.execute(text("SELECT count(*) FROM misconceptions")).scalar() == 6
        engine.dispose()
    finally:
        get_settings.cache_clear()


def test_migration_chain_and_no_drift_on_sqlite(tmp_path, monkeypatch):
    _run_chain(monkeypatch, f"sqlite:///{(tmp_path / 'chain.db').as_posix()}")


@pytest.mark.skipif(not os.getenv("TEST_DATABASE_URL"), reason="set TEST_DATABASE_URL to an empty PostgreSQL+pgvector database")
def test_migration_chain_and_no_drift_on_postgres(monkeypatch):
    url = os.environ["TEST_DATABASE_URL"]
    engine = create_engine(url)
    with engine.begin() as connection:
        connection.execute(text("DROP SCHEMA public CASCADE; CREATE SCHEMA public"))
    engine.dispose()
    _run_chain(monkeypatch, url)
