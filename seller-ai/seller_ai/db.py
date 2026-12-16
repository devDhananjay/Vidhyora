import hashlib
import json
import os
import sqlite3
import time
from contextlib import contextmanager
from pathlib import Path
from uuid import uuid4

from flask import current_app, g
from werkzeug.security import generate_password_hash

from .catalogue import now


def database_path():
    return Path(os.getenv("SELLER_AI_DB", "data/seller-ai.sqlite3")).resolve()


def connect(path):
    connection = sqlite3.connect(path, timeout=10, isolation_level=None)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys=ON")
    return connection


def initialize(path):
    path = Path(path)
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    with open(path, "ab", opener=lambda name, flags: os.open(name, flags, 0o600)):
        pass
    connection = connect(path)
    try:
        connection.execute("PRAGMA journal_mode=WAL")
        files = [Path(__file__).with_name("schema.sql"), *sorted(Path(__file__).with_name("migrations").glob("*.sql"))]
        with write(connection):
            version = connection.execute("PRAGMA user_version").fetchone()[0]
            if version > len(files):
                raise RuntimeError(f"Unsupported Vidyora AI schema version {version}")
            for index, migration in enumerate(files[version:], version + 1):
                source = migration.read_text(encoding="utf-8")
                statement = ""
                for fragment in source.splitlines(keepends=True):
                    # Triggers contain multiple terminated clauses, so use SQLite's parser to find statement boundaries.
                    statement += fragment
                    if sqlite3.complete_statement(statement):
                        connection.execute(statement)
                        statement = ""
                if statement.strip():
                    raise RuntimeError(f"Incomplete migration {migration.name}")
                connection.execute(f"PRAGMA user_version={index}")
    finally:
        connection.close()


def db():
    if "db" not in g:
        g.db = connect(current_app.config["DATABASE"])
    return g.db


def close_db(_error):
    connection = g.pop("db", None)
    if connection is not None:
        connection.close()


@contextmanager
def write(connection):
    connection.execute("BEGIN IMMEDIATE")
    try:
        yield
        connection.commit()
    except BaseException:
        connection.rollback()
        raise


def uid():
    return uuid4().hex


def digest(token):
    return hashlib.sha256(token.encode()).hexdigest()


def limit(connection, action, actor, maximum, period):
    timestamp = int(time.time())
    bucket = timestamp // period
    with write(connection):
        connection.execute("DELETE FROM rate_limits WHERE action=? AND bucket<?", (action, bucket))
        count = connection.execute(
            "INSERT INTO rate_limits VALUES (?,?,?,1) ON CONFLICT(action,actor,bucket)"
            " DO UPDATE SET attempts=attempts+1 RETURNING attempts",
            (action, digest(actor), bucket),
        ).fetchone()[0]
    return count <= maximum


def create_owner(connection, email, password, name):
    user = uid()
    org = uid()
    with write(connection):
        connection.execute("INSERT INTO users VALUES (?,?,?)", (user, email, generate_password_hash(password)))
        connection.execute("INSERT INTO organizations VALUES (?,?)", (org, name))
        connection.execute("INSERT INTO members VALUES (?,?,?)", (org, user, "owner"))
    return org


def sku_exists(connection, org, sku):
    return connection.execute(
        "SELECT sku FROM products WHERE org_id=? AND sku=? UNION ALL SELECT sku FROM product_variants WHERE org_id=? AND sku=?",
        (org, sku, org, sku),
    ).fetchone() is not None


def product(connection, org, product_id):
    return connection.execute("SELECT * FROM products WHERE org_id=? AND id=?", (org, product_id)).fetchone()


def snapshot(connection, row, actor):
    connection.execute("INSERT INTO revisions VALUES (?,?,?,?,?,?)", (
        row["org_id"], row["id"], row["version"], json.dumps(dict(row)), actor, now(),
    ))


def insert_product(connection, org, sku, category, attrs, actor, notes="", status="draft"):
    product_id = uid()
    timestamp = now()
    connection.execute(
        "INSERT INTO products (org_id,id,sku,category,attrs,notes,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)",
        (org, product_id, sku, category, json.dumps(attrs), notes, status, timestamp, timestamp),
    )
    snapshot(connection, product(connection, org, product_id), actor)
    return product_id
