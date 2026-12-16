from .catalogue import Invalid, now
from .workspaces import balance, plan


def job_allowance(connection, org, configured):
    subscription = plan(connection, org)
    if subscription["status"] != "active":
        raise Invalid("Analysis is paused for this workspace plan.")
    return min(configured, subscription["daily_jobs"])


def reserve(connection, org, job_id):
    credits = balance(connection, org)
    if credits is None:
        return
    if credits < 1:
        raise Invalid("The workspace has no remaining AI credits.")
    connection.execute("INSERT INTO credit_entries VALUES (?,?,?,?,?)",
                       (org, "job:" + job_id, -1, "Background analysis reserved", now()))


def refund(connection, org, job_id):
    connection.execute(
        "INSERT OR IGNORE INTO credit_entries SELECT org_id,?,1,'Queued analysis credit returned',?"
        " FROM credit_entries WHERE org_id=? AND id=?",
        ("refund:" + job_id, now(), org, "job:" + job_id),
    )
