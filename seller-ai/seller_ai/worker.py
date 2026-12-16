import json
import os
import time

from . import ai, amazon, amazon_orders, catalogue_imports, credits, mapping_memory, processing, stock_outbox, taxonomy_admin
from .catalogue import now, taxonomy
from .db import connect, database_path, initialize, product, snapshot, write


def threshold():
    value = float(os.getenv("SELLER_AI_CONFIDENCE", ".75"))
    if not 0 <= value <= 1:
        raise RuntimeError("SELLER_AI_CONFIDENCE must be between 0 and 1.")
    return value


def queue(connection, org, ids, uid, daily_limit=100):
    from .catalogue import Invalid
    midnight = now()[:10]
    count = connection.execute("SELECT count(*) FROM jobs WHERE org_id=? AND created_at>=?",
                               (org, midnight)).fetchone()[0]
    queued = []
    for product_id in dict.fromkeys(ids):
        row = product(connection, org, product_id)
        if not row or row["status"] in {"archived", "approved"}:
            continue
        active = connection.execute("SELECT id FROM jobs WHERE org_id=? AND product_id=? AND status IN ('queued','running')",
                                    (org, product_id)).fetchone()
        if active:
            queued.append(active["id"])
            continue
        has_images = connection.execute("SELECT 1 FROM images WHERE org_id=? AND product_id=? LIMIT 1",
                                        (org, product_id)).fetchone()
        has_documents = connection.execute("SELECT 1 FROM product_documents WHERE org_id=? AND product_id=? LIMIT 1",
                                           (org, product_id)).fetchone()
        if not row["notes"] and not has_images and not has_documents:
            continue
        if count >= daily_limit:
            raise Invalid("Daily analysis limit reached.")
        job = uid()
        credits.reserve(connection, org, job)
        connection.execute("INSERT INTO jobs VALUES (?,?,?,?,'queued',NULL,?,?,NULL)",
                           (org, job, product_id, row["version"], now(), now()))
        queued.append(job)
        count += 1
    return queued


def process_one(connection, configured, categories, confidence_threshold):
    claimed_at = int(time.time())
    with write(connection):
        connection.execute(
            "UPDATE jobs SET status='queued',started=NULL,message=?,updated_at=?"
            " WHERE status='running' AND started<? AND NOT EXISTS (SELECT 1 FROM active_analyses a"
            " WHERE a.org_id=jobs.org_id AND a.job_id=jobs.id)",
            ("Recovered before contacting the AI provider.", now(), claimed_at - 600),
        )
        stale = connection.execute(
            "UPDATE jobs SET status='failed',message=?,updated_at=? WHERE status='running' AND started<?"
            " RETURNING org_id,id,status,message",
            ("Worker interrupted. Check provider usage before retrying.", now(), claimed_at - 600),
        ).fetchall()
        for recovery in stale:
            processing.notify(connection, recovery["org_id"], recovery["id"], recovery["status"], recovery["message"])
        connection.execute("DELETE FROM active_analyses WHERE NOT EXISTS (SELECT 1 FROM jobs"
                           " WHERE jobs.org_id=active_analyses.org_id AND jobs.id=active_analyses.job_id AND jobs.status='running')")
        job = connection.execute(
            "SELECT j.* FROM jobs j LEFT JOIN queue_controls q ON j.org_id=q.org_id"
            " LEFT JOIN job_controls c ON j.org_id=c.org_id AND j.id=c.job_id"
            " WHERE j.status='queued' AND coalesce(q.paused,0)=0 AND coalesce(c.paused,0)=0"
            " AND coalesce(c.not_before,0)<=? ORDER BY j.created_at,j.rowid LIMIT 1", (int(time.time()),),
        ).fetchone()
        if not job:
            return False
        org, job_id, product_id = job["org_id"], job["id"], job["product_id"]
        connection.execute("UPDATE jobs SET status='running',started=?,updated_at=? WHERE org_id=? AND id=?",
                           (claimed_at, now(), org, job_id))
    row = product(connection, org, product_id)
    images = [
        (item["digest"], item["preview"]) for item in connection.execute(
            "SELECT images.digest,blobs.preview FROM images JOIN blobs USING(org_id,digest)"
            " WHERE org_id=? AND product_id=? ORDER BY images.position", (org, product_id)
        )
    ]
    documents = tuple(item["text_content"][:5000] for item in connection.execute(
        "SELECT text_content FROM product_documents WHERE org_id=? AND product_id=? ORDER BY created_at,digest LIMIT 4",
        (org, product_id),
    ))

    def log(provider, outcome, input_tokens, output_tokens, started):
        tokens = tuple(token if type(token) is int and token >= 0 else None for token in (input_tokens, output_tokens))
        cost = None
        if None not in (*tokens, provider.input_rate, provider.output_rate):
            cost = (tokens[0] * provider.input_rate + tokens[1] * provider.output_rate) / 1_000_000
        connection.execute(
            "INSERT INTO ai_usage (org_id,job_id,provider,model,outcome,input_tokens,output_tokens,estimated_cost_usd,duration_ms,created_at)"
            " VALUES (?,?,?,?,?,?,?,?,?,?)",
            (org, job_id, provider.name, provider.model, outcome, *tokens, cost, int((time.monotonic() - started) * 1000), now()),
        )

    def finish(status, message):
        modified = connection.execute(
            "UPDATE jobs SET status=?,message=?,updated_at=? WHERE org_id=? AND id=? AND status='running' AND started=?",
            (status, message, now(), org, job_id, claimed_at))
        if modified.rowcount:
            processing.notify(connection, org, job_id, status, message)
            connection.execute("DELETE FROM active_analyses WHERE org_id=? AND job_id=?", (org, job_id))
        return bool(modified.rowcount)

    def owned_claim():
        return connection.execute("SELECT 1 FROM jobs WHERE org_id=? AND id=? AND status='running' AND started=?",
                                  (org, job_id, claimed_at)).fetchone()

    if row["version"] != job["product_version"]:
        with write(connection):
            if finish("cancelled", "Product changed before analysis. Queue it again to analyse the new version."):
                credits.refund(connection, org, job_id)
        return True
    category = row["category"] if row["category"] in categories else "other"
    key = ai.fingerprint(row["notes"], images, category, categories, configured, confidence_threshold, documents)
    with write(connection):
        if not owned_claim():
            return True
        if processing.cancel_requested(connection, org, job_id):
            finish("cancelled", "Cancelled before the provider request.")
            credits.refund(connection, org, job_id)
            return True
        cached = connection.execute("SELECT result FROM ai_cache WHERE org_id=? AND fingerprint=?", (org, key)).fetchone()
        if not cached and not connection.execute("INSERT OR IGNORE INTO active_analyses VALUES (?,?,?)", (org, key, job_id)).rowcount:
            connection.execute("UPDATE jobs SET status='queued',started=NULL,updated_at=? WHERE org_id=? AND id=?",
                               (now(), org, job_id))
            connection.execute("INSERT INTO job_controls (org_id,job_id,not_before) VALUES (?,?,?)"
                               " ON CONFLICT(org_id,job_id) DO UPDATE SET not_before=excluded.not_before",
                               (org, job_id, int(time.time()) + 4))
            return True
    try:
        if cached:
            result = json.loads(cached["result"])
        else:
            result = ai.analyze(configured, row["notes"], images, category, categories, confidence_threshold, log, documents,
                                cancelled=lambda: processing.cancel_requested(connection, org, job_id))
    except ai.ProviderFailure as error:
        with write(connection):
            cancelled = processing.cancel_requested(connection, org, job_id)
            finish("cancelled" if cancelled else "failed", "Analysis cancelled." if cancelled else str(error))
        return True

    with write(connection):
        if not owned_claim():
            return True
        if not cached:
            connection.execute("INSERT OR IGNORE INTO ai_cache VALUES (?,?,?)", (org, key, json.dumps(result)))
        current = product(connection, org, product_id)
        if processing.cancel_requested(connection, org, job_id):
            finish("cancelled", "Analysis cancelled. Provider responses received before cancellation were not applied.")
            return True
        if current["version"] != job["product_version"]:
            finish("cancelled", "Product changed during analysis. Queue the new version to apply suggestions.")
            return True
        result = mapping_memory.apply(connection, org, result, categories)
        attrs = json.loads(current["attrs"])
        for field, observation in result["attributes"].items():
            prior = attrs.get(field)
            if not prior or prior["status"] in {"ai_detected", "ai_suggested", "missing"}:
                attrs[field] = observation | {"updated_at": now()}
        seller = connection.execute("SELECT name FROM organizations WHERE id=?", (org,)).fetchone()
        from .enrichment import apply_defaults
        from . import org_defaults
        seller_name = seller["name"] if seller else ""
        attrs = apply_defaults(
            result["category"], attrs, categories,
            seller_name=seller_name,
            workspace_defaults=org_defaults.load(connection, org, seller_name=seller_name),
        )
        connection.execute(
            "UPDATE products SET category=?,attrs=?,status='review',version=version+1,updated_at=? WHERE org_id=? AND id=?",
            (result["category"], json.dumps(attrs), now(), org, product_id),
        )
        snapshot(connection, product(connection, org, product_id), "ai:" + job_id)
        note = "Used cached observations." if cached else "Ready for seller review."
        if result["category"] == "other" and not result["attributes"]:
            note = "No reliable observations. Add details or choose the category manually."
        finish("completed", note)
    return True


def run(once=False):
    from concurrent.futures import ThreadPoolExecutor
    from threading import Event

    path = database_path()
    initialize(path)
    settings = ai.providers()
    categories = taxonomy()
    confidence_threshold = threshold()
    slots = int(os.getenv("SELLER_AI_WORKER_CONCURRENCY", "2"))
    if not 1 <= slots <= 8:
        raise RuntimeError("SELLER_AI_WORKER_CONCURRENCY must be between 1 and 8.")
    stopped = Event()

    def loop():
        connection = connect(path)
        try:
            while not stopped.is_set():
                published = amazon.process_queued(connection)
                analyzed = process_one(connection, settings, taxonomy_admin.active_categories(connection, categories), confidence_threshold)
                imported = catalogue_imports.process(connection, categories)
                fetched = amazon_orders.poll(connection)
                delivered = stock_outbox.process(connection)
                if once:
                    return
                if not (published or analyzed or imported or fetched or delivered):
                    stopped.wait(1)
        except BaseException:
            stopped.set()
            raise
        finally:
            connection.close()

    if once or slots == 1:
        loop()
        return
    with ThreadPoolExecutor(max_workers=slots, thread_name_prefix="vidyora-job") as executor:
        futures = [executor.submit(loop) for _ in range(slots)]
        try:
            for future in futures:
                future.result()
        finally:
            stopped.set()
