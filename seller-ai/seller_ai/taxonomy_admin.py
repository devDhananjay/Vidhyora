import json
import math

from flask import abort, g, jsonify

from .catalogue import COMMON, FIELD_ID, Invalid, now
from .db import db, write
from .workspaces import audit


def active_categories(connection, base):
    overrides = {row["id"]: json.loads(row["schema"]) for row in connection.execute("SELECT id,schema FROM taxonomy_overrides")}
    return base | overrides


def validate_schema(label, aliases, fields):
    if not isinstance(label, str) or not label.strip() or len(label) > 140:
        raise Invalid("Enter a category label up to 140 characters.")
    if not isinstance(aliases, list) or len(aliases) > 45 or any(
        not isinstance(alias, str) or not alias.strip() or len(alias) > 80 for alias in aliases
    ):
        raise Invalid("Enter a list of up to 45 category aliases.")
    if not isinstance(fields, dict) or len(fields) > 70:
        raise Invalid("Enter an object containing up to 70 category attributes.")
    for key, spec in fields.items():
        if not FIELD_ID.fullmatch(key) or key in COMMON or not isinstance(spec, dict):
            raise Invalid(f"Invalid category attribute {key}. Common fields are managed by the application.")
        supported = {"type", "manual", "required", "options", "unit", "min", "max", "required_if"}
        if spec.keys() - supported or spec.get("type", "text") not in ("text", "integer", "number"):
            raise Invalid(f"Unsupported attribute configuration for {key}.")
        if any(flag in spec and type(spec[flag]) is not bool for flag in ("manual", "required")):
            raise Invalid(f"Manual and required flags must be boolean for {key}.")
        if "unit" in spec and (not isinstance(spec["unit"], str) or len(spec["unit"]) > 20):
            raise Invalid(f"Unit is invalid for {key}.")
        if "options" in spec and (spec.get("type", "text") != "text" or not isinstance(spec["options"], list) or
            not 1 <= len(spec["options"]) <= 100 or any(
                not isinstance(value, str) or not value.strip() or len(value) > 100 for value in spec["options"]
            )
        ):
            raise Invalid(f"Use a list of text options for {key}.")
        for limit in ("min", "max"):
            if limit in spec and (
                type(spec[limit]) not in (int, float) or not -1e12 <= spec[limit] <= 1e12
            ):
                raise Invalid(f"Use a bounded number for {key} {limit}.")
        if spec.get("min", -math.inf) > spec.get("max", math.inf):
            raise Invalid(f"The minimum exceeds the maximum for {key}.")
        condition = spec.get("required_if")
        if condition is not None and (
            not isinstance(condition, dict) or condition.keys() != {"field", "equals"} or
            not isinstance(condition["field"], str) or condition["field"] not in (fields.keys() | COMMON.keys()) - {key} or
            type(condition["equals"]) not in (str, float, int)
        ):
            raise Invalid(f"Invalid required_if rule for {key}.")
    return {"label": label.strip(), "aliases": [alias.strip() for alias in aliases], "fields": fields}


def put_routes(api, body):
    def require_admin():
        if not db().execute("SELECT 1 FROM platform_admins WHERE user_id=?", (g.member["user_id"],)).fetchone():
            abort(403, description="Only platform admins can manage the taxonomy.")

    @api.get("/api/admin/taxonomy")
    def taxonomy_settings():
        require_admin()
        return jsonify(categories=g.categories)

    @api.put("/api/admin/taxonomy/<key>")
    def save_category(key):
        require_admin()
        if key == "other" or not FIELD_ID.fullmatch(key):
            raise Invalid("Use a lowercase category identifier other than other.")
        data = body()
        category = validate_schema(data.get("label"), data.get("aliases"), data.get("fields"))
        with write(db()):
            db().execute("INSERT INTO taxonomy_overrides VALUES (?,?,?,?) ON CONFLICT(id) DO UPDATE SET"
                         " schema=excluded.schema,actor=excluded.actor,updated_at=excluded.updated_at",
                         (key, json.dumps(category, ensure_ascii=False), g.member["user_id"], now()))
            audit(db(), g.org, g.member["user_id"], "taxonomy.saved", f"Category {key} saved.")
        return jsonify(category=category)
