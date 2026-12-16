import hashlib
import unicodedata

from .catalogue import AI_SAFE_FIELDS, Invalid, attribute, clean, definitions, now

APPROVED_SOURCES = {"image", "seller_notes", "document", "supplier_catalogue", "development"}
REUSABLE_FIELDS = AI_SAFE_FIELDS - {"name"}


def fingerprint(value):
    return hashlib.sha256(" ".join(unicodedata.normalize("NFKC", value).casefold().split()).encode()).hexdigest()


def record(connection, org, product_id, actor, category, field, prior, value):
    if field not in REUSABLE_FIELDS or category == "other" or not prior or prior.get("source") not in APPROVED_SOURCES:
        return
    observed = prior.get("value")
    if prior.get("status") not in {"ai_detected", "ai_suggested", "needs_review"} or not isinstance(observed, str) or (
        not isinstance(value, str) or not 0 < len(value) <= 160 or not 0 < len(observed) <= 160 or
        fingerprint(value) == fingerprint(observed)
    ):
        return
    connection.execute(
        "INSERT INTO mapping_corrections VALUES (?,?,?,?,?,?,?,?,?)"
        " ON CONFLICT(org_id,product_id,category,field,observed_key) DO UPDATE SET"
        " corrected=excluded.corrected,actor=excluded.actor,updated_at=excluded.updated_at",
        (org, product_id, category, field, fingerprint(observed), observed, value, actor, now()),
    )


def candidate(connection, org, category, field, observed):
    key = fingerprint(observed)
    return connection.execute(
        "SELECT corrected,count(*) AS confirmations,count(DISTINCT corrected) AS alternatives"
        " FROM mapping_corrections memory WHERE org_id=? AND category=? AND field=? AND observed_key=?"
        " AND NOT EXISTS (SELECT 1 FROM disabled_mapping_rules disabled WHERE disabled.org_id=memory.org_id"
        " AND disabled.category=memory.category AND disabled.field=memory.field AND disabled.observed_key=memory.observed_key)",
        (org, category, field, key),
    ).fetchone()


def apply(connection, org, result, categories):
    category = result["category"]
    specs = definitions(category, categories)
    attributes = dict(result["attributes"])
    for key in attributes.keys() & REUSABLE_FIELDS & specs.keys():
        spec = specs[key]
        observation = attributes[key]
        raw = observation.get("value")
        if spec.get("manual") or not isinstance(raw, str) or not raw:
            continue
        match = candidate(connection, org, category, key, raw)
        if match["confirmations"] < 2 or match["alternatives"] != 1:
            continue
        try:
            suggestion = clean(match["corrected"], spec)
        except Invalid:
            continue
        attributes[key] = attribute(suggestion, spec, "mapping_memory", "ai_suggested", evidence={
            "observed": raw, "confirmed_examples": match["confirmations"],
            "original": observation["evidence"],
        })
    return result | {"attributes": attributes}


def list_rules(connection, org):
    return [dict(row) for row in connection.execute(
        "SELECT m.category,m.field,m.observed_key,min(m.observed) AS observed,min(m.corrected) AS corrected,"
        " count(*) confirmations,count(DISTINCT m.corrected) alternatives,"
        " CASE WHEN d.observed_key IS NULL THEN 0 ELSE 1 END disabled,max(m.updated_at) AS updated_at"
        " FROM mapping_corrections m LEFT JOIN disabled_mapping_rules d USING (org_id,category,field,observed_key)"
        " WHERE m.org_id=? GROUP BY m.category,m.field,m.observed_key ORDER BY updated_at DESC LIMIT 200",
        (org,),
    )]
