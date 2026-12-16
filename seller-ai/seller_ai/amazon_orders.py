"""Read seller-fulfilled India order snapshots into a workspace review inbox."""
import os
import time
from datetime import UTC, datetime, timedelta
from urllib.parse import urlencode
from urllib.request import Request

from . import amazon
from .catalogue import SKU, now
from .db import uid, write

URL = "https://sellingpartnerapi-eu.amazon.com/orders/2026-01-01/orders"
POLL_SECONDS = 300
ORDERED = {"UNSHIPPED", "PARTIALLY_SHIPPED", "SHIPPED"}


def initial_cursor():
    value = os.getenv("SELLER_AI_AMAZON_ORDERS_START_UTC", "")
    if not value:
        return None
    try:
        parsed = datetime.fromisoformat(value)
        if parsed.utcoffset() != timedelta(0):
            return None
    except ValueError:
        return None
    return parsed.astimezone(UTC).isoformat(timespec="seconds")


def object_or_empty(value):
    return value if isinstance(value, dict) else {}


def normalize(order):
    channel = object_or_empty(order.get("salesChannel"))
    fulfillment = object_or_empty(order.get("fulfillment"))
    if channel.get("marketplaceId") != amazon.MARKETPLACE or fulfillment.get("fulfilledBy") != "MERCHANT":
        return []
    order_id = order.get("orderId")
    items = order.get("orderItems", [])
    if not isinstance(order_id, str) or not 1 <= len(order_id) <= 100 or not isinstance(items, list):
        return []
    try:
        updated = datetime.fromisoformat(order["lastUpdatedTime"])
        if updated.utcoffset() is None:
            return []
        version = int(updated.timestamp() * 1000)
    except (KeyError, TypeError, ValueError, OverflowError):
        return []
    rows = []
    for item in items:
        item = object_or_empty(item)
        line = item.get("orderItemId")
        sku = object_or_empty(item.get("product")).get("sellerSku")
        units = item.get("quantityOrdered")
        if not isinstance(line, str) or not 1 <= len(line) <= 100 or not isinstance(sku, str) or not SKU.fullmatch(sku):
            continue
        status = fulfillment.get("fulfillmentStatus")
        cancel = object_or_empty(item.get("cancellation")).get("cancellationExecution")
        fulfillment_counts = object_or_empty(item.get("fulfillment"))
        shipped = fulfillment_counts.get("quantityFulfilled")
        remaining = fulfillment_counts.get("quantityUnfulfilled")
        reserved = None
        if type(units) is int and 0 <= units <= 10 ** 7:
            if status == "CANCELLED" and type(shipped) is int and 0 <= shipped <= units:
                reserved = shipped
            elif status in ORDERED and cancel:
                if type(shipped) is int and type(remaining) is int and min(shipped, remaining) >= 0 and shipped + remaining <= units:
                    reserved = shipped + remaining
            elif status in ORDERED:
                reserved = units
        rows.append((order_id, line, sku, version, reserved,
                     None if reserved is not None else "Confirm the committed units from Amazon before adjusting stock."))
    return rows


def fetch_page(cfg, start, end, token):
    params = {"lastUpdatedAfter": start, "lastUpdatedBefore": end, "marketplaceIds": amazon.MARKETPLACE,
              "fulfilledBy": "MERCHANT", "includedData": "FULFILLMENT,CANCELLATION", "maxResultsPerPage": 50}
    if token:
        params["paginationToken"] = token
    response = amazon.response_json(Request(URL + "?" + urlencode(params), headers={
        "x-amz-access-token": amazon.access_token(cfg), "Accept": "application/json",
        "User-Agent": "VidyoraAI/1.0 (Language=Python)",
    }))
    items = response.get("orders")
    next_page = object_or_empty(response.get("pagination")).get("nextToken")
    if not isinstance(items, list) or any(not isinstance(order, dict) for order in items) or (
        next_page is not None and (not isinstance(next_page, str) or not 1 <= len(next_page) <= 4096 or next_page == token)
    ):
        raise amazon.UpstreamError("Amazon returned incomplete order pagination.")
    return [row for order in items for row in normalize(order)], next_page


def poll(connection):
    anchor = initial_cursor()
    org = os.getenv("SELLER_AI_AMAZON_ORG_ID")
    cfg = amazon.config_for(org) if anchor and org else None
    if not cfg or not connection.execute("SELECT 1 FROM organizations WHERE id=?", (org,)).fetchone():
        return False
    key = (org, cfg.digest)
    clock = int(time.time())
    if connection.execute("SELECT 1 FROM amazon_order_sync WHERE org_id=? AND connection_digest=? AND next_poll>?",
                          (*key, clock)).fetchone():
        return False
    claim = uid()
    with write(connection):
        connection.execute("INSERT OR IGNORE INTO amazon_order_sync (org_id,connection_digest,cursor_from,next_poll) VALUES (?,?,?,0)",
                           (*key, anchor))
        row = connection.execute("SELECT cursor_from,window_end,page_token FROM amazon_order_sync"
                                 " WHERE org_id=? AND connection_digest=? AND next_poll<=?", (*key, clock)).fetchone()
        if not row:
            return False
        end = row["window_end"] or (datetime.now(UTC) - timedelta(minutes=3)).isoformat(timespec="seconds")
        if end <= row["cursor_from"]:
            connection.execute("UPDATE amazon_order_sync SET next_poll=? WHERE org_id=? AND connection_digest=?", (clock + POLL_SECONDS, *key))
            return False
        start = row["cursor_from"]
        if not row["window_end"]:
            limited = datetime.fromisoformat(start) + timedelta(hours=12)
            end = min(end, limited.isoformat(timespec="seconds"))
        connection.execute("UPDATE amazon_order_sync SET window_end=?,lease_id=?,next_poll=? WHERE org_id=? AND connection_digest=?",
                           (end, claim, clock + POLL_SECONDS, *key))
    try:
        rows, next_page = fetch_page(cfg, start, end, row["page_token"])
    except amazon.UpstreamError as error:
        with write(connection):
            token = None if error.status_code == 400 else row["page_token"]
            connection.execute("UPDATE amazon_order_sync SET lease_id=NULL,page_token=?,problem=?"
                               " WHERE org_id=? AND connection_digest=? AND lease_id=?", (token, str(error), *key, claim))
        return True
    with write(connection):
        if not connection.execute("SELECT 1 FROM amazon_order_sync WHERE org_id=? AND connection_digest=? AND lease_id=?",
                                  (*key, claim)).fetchone():
            return True
        connection.executemany(
            "INSERT INTO amazon_order_inbox VALUES (?,?,?,?,?,?,?,?)"
            " ON CONFLICT(org_id,connection_digest,order_id,line_id) DO UPDATE SET sku=excluded.sku,"
            " source_version=excluded.source_version,reserved_units=excluded.reserved_units,finding=excluded.finding"
            " WHERE excluded.source_version>amazon_order_inbox.source_version",
            [(*key, *entry) for entry in rows],
        )
        connection.execute("UPDATE amazon_order_sync SET cursor_from=?,window_end=?,page_token=?,lease_id=NULL,"
                           " last_success=?,problem=NULL WHERE org_id=? AND connection_digest=?",
                           (start if next_page else end, end if next_page else None, next_page, now(), *key))
    return True
