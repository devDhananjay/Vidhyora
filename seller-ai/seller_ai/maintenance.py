"""Operator-only backup and retention procedures for the dedicated catalogue store."""
import os
import sqlite3
import time
from contextlib import closing
from pathlib import Path

import click

from .db import connect, database_path, write


def snapshot_file(source_path, destination):
    origin = Path(source_path).resolve()
    destination = Path(destination)
    if not origin.is_file():
        raise OSError("The Vidyora AI database does not exist.")
    fd = os.open(destination, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    os.close(fd)
    try:
        with closing(sqlite3.connect(origin.as_uri() + "?mode=ro", uri=True)) as source, closing(connect(destination)) as target:
            source.backup(target)
            if target.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
                raise OSError("The backup failed SQLite integrity verification.")
            if target.execute("PRAGMA foreign_key_check").fetchone():
                raise OSError("The backup contains an invalid workspace relationship.")
    except BaseException:
        destination.unlink(missing_ok=True)
        raise


def add_cli(app):
    @app.cli.command("backup-catalogue")
    @click.argument("destination", type=click.Path(path_type=Path))
    def backup_catalogue(destination):
        try:
            snapshot_file(app.config["DATABASE"], destination)
        except (OSError, sqlite3.Error) as error:
            raise click.ClickException(str(error)) from error
        click.echo("Vidyora AI backup created and verified.")

    @app.cli.command("prune-expired-access")
    @click.option("--apply", is_flag=True, help="Remove only expired sessions, account links and revoked/expired image shares.")
    def prune_expired_access(apply):
        timestamp = int(time.time())
        with closing(connect(app.config.get("DATABASE") or database_path())) as connection, write(connection):
            selections = (
                ("sessions", "expires<=?"), ("account_links", "expires<=?"),
                ("public_image_links", "expires<=? OR revoked_at IS NOT NULL"),
            )
            for table, predicate in selections:
                if apply:
                    count = connection.execute(f"DELETE FROM {table} WHERE {predicate}", (timestamp,)).rowcount
                else:
                    count = connection.execute(f"SELECT count(*) FROM {table} WHERE {predicate}", (timestamp,)).fetchone()[0]
                click.echo(f"{table}: {count} " + ("removed" if apply else "eligible"))
