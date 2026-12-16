from flask import abort, g, jsonify

from .catalogue import Invalid, now
from .db import db, write
from .workspaces import audit


def notify(connection, org, job, status, message):
    connection.execute(
        "INSERT OR IGNORE INTO job_notifications VALUES (?,?,?,?,?)",
        (org, job, status, message, now()),
    )


def cancel_requested(connection, org, job):
    return connection.execute(
        "SELECT 1 FROM job_controls WHERE org_id=? AND job_id=? AND cancel_requested=1", (org, job)
    ).fetchone() is not None


def put_routes(api, body):
    @api.post("/api/jobs/queue")
    def control_queue():
        if g.member["role"] != "owner":
            abort(403, description="Only workspace owners can pause or resume the entire queue.")
        paused = body().get("paused")
        if type(paused) is not bool:
            raise Invalid("Choose whether to pause the queue.")
        with write(db()):
            db().execute(
                "INSERT INTO queue_controls VALUES (?,?,?,?) ON CONFLICT(org_id) DO UPDATE SET"
                " paused=excluded.paused,actor=excluded.actor,updated_at=excluded.updated_at",
                (g.org, int(paused), g.member["user_id"], now()),
            )
            audit(db(), g.org, g.member["user_id"], "queue.paused" if paused else "queue.resumed",
                  "Workspace analysis queue paused." if paused else "Workspace analysis queue resumed.")
        return jsonify(paused=paused)

    @api.post("/api/jobs/<job_id>/pause")
    def pause_job(job_id):
        paused = body().get("paused")
        if type(paused) is not bool:
            raise Invalid("Choose whether to pause the queued job.")
        with write(db()):
            row = db().execute("SELECT status FROM jobs WHERE org_id=? AND id=?", (g.org, job_id)).fetchone()
            if not row:
                abort(404, description="Processing job was not found.")
            if row["status"] != "queued":
                return jsonify(error="Only queued jobs can be paused and resumed."), 409
            db().execute(
                "INSERT INTO job_controls (org_id,job_id,paused) VALUES (?,?,?)"
                " ON CONFLICT(org_id,job_id) DO UPDATE SET paused=excluded.paused",
                (g.org, job_id, int(paused)),
            )
        return jsonify(paused=paused)

    @api.get("/api/notifications")
    def notifications():
        notices = [dict(row) for row in db().execute(
            "SELECT n.job_id,n.status,n.message,n.created_at,j.product_id,p.sku,r.read_at"
            " FROM job_notifications n JOIN jobs j ON n.org_id=j.org_id AND n.job_id=j.id"
            " JOIN products p ON j.org_id=p.org_id AND j.product_id=p.id"
            " LEFT JOIN notification_receipts r ON r.org_id=n.org_id AND r.job_id=n.job_id AND r.user_id=?"
            " WHERE n.org_id=? ORDER BY n.created_at DESC,n.rowid DESC LIMIT 75",
            (g.member["user_id"], g.org),
        )]
        unread = db().execute(
            "SELECT count(*) FROM job_notifications n WHERE n.org_id=? AND NOT EXISTS"
            " (SELECT 1 FROM notification_receipts r WHERE r.org_id=n.org_id AND r.job_id=n.job_id AND r.user_id=?)",
            (g.org, g.member["user_id"]),
        ).fetchone()[0]
        return jsonify(notifications=notices, unread=unread)

    @api.post("/api/notifications/read")
    def mark_read():
        requested = body().get("job_id")
        if requested is not None and (not isinstance(requested, str) or len(requested) != 32):
            raise Invalid("Invalid job notification.")
        parameters = (g.member["user_id"], now(), g.org)
        query = (
            "INSERT OR IGNORE INTO notification_receipts SELECT org_id,job_id,?,? FROM job_notifications WHERE org_id=?"
        )
        if requested is not None:
            query += " AND job_id=?"
            parameters += (requested,)
        db().execute(query, parameters)
        return jsonify(ok=True)
