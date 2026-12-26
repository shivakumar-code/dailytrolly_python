from __future__ import annotations

import base64
import ast
import json
import os
import re
import secrets
import sqlite3
import threading
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

from flask import Flask, g, jsonify, request, send_from_directory, session


ROOT = Path(__file__).resolve().parent
DATABASE = Path(os.environ.get("DAILYTROLLY_DATABASE", ROOT / "dailytrolly.sqlite3"))
UPLOADS = ROOT / "static" / "uploads"
FREE_DELIVERY_THRESHOLD = 199
DELIVERY_FEE = 0
HANDLING_FEE = 0
APP_LOCK = threading.RLock()

app = Flask(__name__, static_folder="static", static_url_path="/static")
app.secret_key = os.environ.get("DAILYTROLLY_SECRET_KEY") or secrets.token_hex(32)
app.config.update(
    SESSION_COOKIE_HTTPONLY=True,
    SESSION_COOKIE_SAMESITE="Lax",
    SESSION_COOKIE_SECURE=os.environ.get("DAILYTROLLY_HTTPS", "").lower() == "true",
    MAX_CONTENT_LENGTH=5 * 1024 * 1024,
)


class APIError(Exception):
    def __init__(self, message: str, status: int = 400, code: str = "error") -> None:
        super().__init__(message)
        self.message = message
        self.status = status
        self.code = code


def now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def round_money(value: Any) -> float:
    return round(float(value or 0) + 1e-10, 2)


def next_id(rows: list[dict[str, Any]]) -> int:
    return max((int(row.get("id", 0)) for row in rows), default=0) + 1


def normalize_mobile(value: Any) -> str:
    digits = re.sub(r"\D", "", str(value or ""))
    if len(digits) == 12 and digits.startswith("91"):
        digits = digits[2:]
    return digits if len(digits) == 10 and digits[0] in "6789" else ""


def catalog_data() -> dict[str, Any]:
    source = (ROOT / "static" / "catalog.js").read_text(encoding="utf-8")
    start, end = source.index("{"), source.rindex("}") + 1
    catalog_json = re.sub(
        r"([{,]\s*)([A-Za-z_$][\w$]*)(\s*:)",
        r'\1"\2"\3',
        source[start:end],
    )
    catalog_json = re.sub(
        r"(:\s*)'(?:\\.|[^'\\])*'(?=\s*[,}])",
        lambda match: match.group(1) + json.dumps(
            ast.literal_eval(match.group(0).split(":", 1)[1].strip()),
            ensure_ascii=False,
        ),
        catalog_json,
    )
    catalog_json = re.sub(r",(\s*[}\]])", r"\1", catalog_json)
    data = json.loads(catalog_json)
    data["version"] = f"{data.get('version', 'default')}-precise-product-photos-v2"
    for product in data["products"]:
        image_url = product.get("image_url", "")
        if image_url.startswith("./"):
            image_url = image_url[2:]
            product["image_url"] = image_url
        if image_url.startswith("static/"):
            product["image_url"] = f"/{image_url}"
    return data


def initial_state() -> dict[str, Any]:
    catalog = catalog_data()
    return {
        "categories": catalog["categories"],
        "products": catalog["products"],
        "coupons": catalog.get("coupons", []),
        "catalog_version": catalog.get("version", "default"),
        "users": [],
        "trolley_items": [],
        "addresses": [],
        "orders": [],
        "notifications": [],
    }


def connect_db() -> sqlite3.Connection:
    DATABASE.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(DATABASE, timeout=15, isolation_level=None)
    connection.row_factory = sqlite3.Row
    try:
        connection.execute("PRAGMA busy_timeout = 15000")
        connection.execute("PRAGMA journal_mode = WAL")
        connection.execute(
            "CREATE TABLE IF NOT EXISTS app_state "
            "(id INTEGER PRIMARY KEY CHECK (id = 1), payload TEXT NOT NULL, updated_at TEXT NOT NULL)"
        )
        connection.execute("BEGIN IMMEDIATE")
        row = connection.execute("SELECT payload FROM app_state WHERE id = 1").fetchone()
        latest_catalog = initial_state()
        if row is None:
            payload = json.dumps(latest_catalog, ensure_ascii=False)
            connection.execute(
                "INSERT INTO app_state (id, payload, updated_at) VALUES (1, ?, ?)",
                (payload, now()),
            )
        else:
            payload = row["payload"]
        g.connection = connection
        g.state = json.loads(payload)
        g.state_dirty = False
        if g.state.get("catalog_version") != latest_catalog["catalog_version"]:
            g.state["products"] = latest_catalog["products"]
            g.state["categories"] = latest_catalog["categories"]
            g.state["trolley_items"] = []
            g.state["catalog_version"] = latest_catalog["catalog_version"]
            g.state_dirty = True
    except BaseException:
        connection.close()
        raise


@app.before_request
def begin_request() -> None:
    APP_LOCK.acquire()
    try:
        connect_db()
        if "cart_owner" not in session:
            session["cart_owner"] = f"guest:{uuid.uuid4().hex}"
        g.owner = f"user:{session['user_id']}" if session.get("user_id") else session["cart_owner"]
    except Exception:
        APP_LOCK.release()
        raise


@app.after_request
def finish_request(response):
    connection = getattr(g, "connection", None)
    if connection is not None:
        try:
            if getattr(g, "state_dirty", False):
                connection.execute(
                    "UPDATE app_state SET payload = ?, updated_at = ? WHERE id = 1",
                    (json.dumps(g.state, ensure_ascii=False), now()),
                )
            connection.commit()
        finally:
            connection.close()
            g.connection = None
            APP_LOCK.release()
    return response


@app.teardown_request
def release_failed_request(error: BaseException | None) -> None:
    connection = getattr(g, "connection", None)
    if connection is not None:
        try:
            connection.rollback()
            connection.close()
        finally:
            g.connection = None
            APP_LOCK.release()


@app.errorhandler(APIError)
def handle_api_error(error: APIError):
    return jsonify({"error": error.message, "code": error.code}), error.status


@app.errorhandler(404)
def handle_not_found(error):
    if request.path.startswith("/api/"):
        return jsonify({"error": "Endpoint not found.", "code": "not_found"}), 404
    return error


@app.errorhandler(413)
def handle_large_request(error):
    return jsonify({"error": "The uploaded image is too large.", "code": "file_too_large"}), 413


def state() -> dict[str, Any]:
    return g.state


def save_state() -> None:
    g.state_dirty = True


def current_user() -> dict[str, Any] | None:
    return next(
        (row for row in state()["users"] if row["id"] == session.get("user_id")),
        None,
    )


def require_user() -> dict[str, Any]:
    user = current_user()
    if not user:
        raise APIError("Please sign in with your mobile number to continue.", 401, "unauthorized")
    return user


def require_admin() -> dict[str, Any]:
    user = require_user()
    if user.get("role") != "admin":
        raise APIError("Administrator access required.", 403, "forbidden")
    return user


def product_by_id(product_id: Any) -> dict[str, Any] | None:
    return next((p for p in state()["products"] if int(p["id"]) == int(product_id)), None)


def variant_by_id(product: dict[str, Any] | None, variant_id: Any) -> dict[str, Any] | None:
    if not product or variant_id is None:
        return None
    return next((v for v in product.get("variants", []) if int(v["id"]) == int(variant_id)), None)


def stock_for(product: dict[str, Any] | None, variant: dict[str, Any] | None = None) -> float | None:
    value = variant.get("stock") if variant and "stock" in variant else (product or {}).get("stock")
    return None if value is None or value == "" else float(value)


def product_payload(product: dict[str, Any]) -> dict[str, Any]:
    row = dict(product)
    mrp, price = round_money(row.get("mrp")), round_money(row.get("selling_price"))
    savings = max(0, round_money(mrp - price))
    row.update(
        image_url=row.get("image_url") or "",
        mrp=mrp,
        selling_price=price,
        savings=savings,
        discount_percent=round(savings / mrp * 100) if mrp else 0,
        stock=stock_for(product),
        is_deal=bool(row.get("is_deal")),
        is_active=bool(row.get("is_active")),
    )
    variants = []
    for variant in product.get("variants", []):
        v = dict(variant)
        vmrp, vprice = round_money(v.get("mrp")), round_money(v.get("selling_price"))
        vsavings = max(0, round_money(vmrp - vprice))
        v.update(
            mrp=vmrp,
            selling_price=vprice,
            savings=vsavings,
            discount_percent=round(vsavings / vmrp * 100) if vmrp else 0,
            stock=stock_for(product, variant),
            is_default=bool(v.get("is_default")),
        )
        variants.append(v)
    row["variants"] = variants
    return row


def address_payload(address: dict[str, Any] | None) -> dict[str, Any] | None:
    return dict(address) if address else None


def user_payload(user: dict[str, Any]) -> dict[str, Any]:
    addresses = [a for a in state()["addresses"] if a["user_id"] == user["id"]]
    active = next((a for a in addresses if a["id"] == user.get("active_address_id")), None)
    active = active or next((a for a in addresses if a.get("is_default")), None)
    active = active or (addresses[0] if addresses else None)
    return {
        "id": user["id"], "name": user["name"], "mobile": user["mobile"],
        "country_code": "+91", "role": user["role"],
        "active_address_id": active["id"] if active else None,
        "active_address": address_payload(active),
        "unread_notifications": sum(
            1 for n in state()["notifications"]
            if n["user_id"] == user["id"] and not n["is_read"]
        ),
        "created_at": user["created_at"],
    }


def add_notification(
    user_id: int, title: str, message: str, kind: str = "order",
    related_order_id: int | None = None,
) -> None:
    rows = state()["notifications"]
    rows.append({
        "id": next_id(rows), "user_id": user_id, "title": title,
        "message": message, "kind": kind, "is_read": False,
        "related_order_id": related_order_id, "created_at": now(),
    })


def product_search(query: str, limit: int = 8) -> list[dict[str, Any]]:
    query = query.strip().lower()
    if not query:
        return []
    categories = {c["slug"]: c["name"] for c in state()["categories"]}
    matches = [
        p for p in state()["products"] if p.get("is_active")
        and query in " ".join((
            p.get("name", ""), p.get("brand", ""), p.get("keywords", ""),
            categories.get(p.get("category_slug", ""), ""),
        )).lower()
    ]
    matches.sort(key=lambda p: (not bool(p.get("is_deal")), p.get("name", "").lower()))
    return [product_payload(p) for p in matches[:limit]]


def filtered_products() -> list[dict[str, Any]]:
    args = request.args
    query = args.get("q", "").strip().lower()
    category = args.get("category")
    deal = args.get("deal", "").lower() in {"1", "true", "yes"}
    categories = {c["slug"]: c["name"] for c in state()["categories"]}
    products = [p for p in state()["products"] if p.get("is_active")]
    if category and category != "all":
        products = [p for p in products if p.get("category_slug") == category]
    if deal:
        products = [p for p in products if p.get("is_deal")]
    if query:
        products = [
            p for p in products
            if query in " ".join((
                p.get("name", ""), p.get("brand", ""), p.get("keywords", ""),
                categories.get(p.get("category_slug", ""), ""),
            )).lower()
        ]
    sort = args.get("sort", "featured")
    if sort == "price_asc":
        products.sort(key=lambda p: (float(p.get("selling_price", 0)), int(p["id"])))
    elif sort == "price_desc":
        products.sort(key=lambda p: (-float(p.get("selling_price", 0)), int(p["id"])))
    elif sort == "discount":
        products.sort(key=lambda p: (-(float(p.get("mrp", 0)) - float(p.get("selling_price", 0))), int(p["id"])))
    elif sort == "name":
        products.sort(key=lambda p: p.get("name", "").lower())
    else:
        products.sort(key=lambda p: (not bool(p.get("is_deal")), int(p["id"])))
    return [product_payload(p) for p in products]


def find_coupon(code: str, subtotal: float) -> tuple[dict[str, Any] | None, str | None]:
    clean = str(code or "").strip().upper()
    if not clean:
        return None, None
    coupon = next((c for c in state()["coupons"] if c["code"].upper() == clean), None)
    if not coupon:
        return None, "Coupon code not found or inactive."
    minimum = round_money(coupon["min_order_amount"])
    if subtotal < minimum:
        needed = round_money(minimum - subtotal)
        return None, f"Add ₹{needed:g} more to use {coupon['code']} (min order ₹{minimum:g})."
    discount = (
        round_money(coupon["discount_value"])
        if coupon["discount_type"] == "flat"
        else round_money(subtotal * float(coupon["discount_value"]) / 100)
    )
    if coupon.get("max_discount") is not None:
        discount = min(discount, round_money(coupon["max_discount"]))
    discount = min(discount, subtotal)
    return {
        "code": coupon["code"], "title": coupon["title"],
        "description": coupon["description"], "discount": discount,
        "min_order_amount": minimum,
    }, None


def build_trolley(owner: str, coupon_code: str = "") -> dict[str, Any]:
    items = []
    subtotal_mrp = subtotal_selling = 0.0
    item_count = 0
    has_unavailable = False
    for entry in state()["trolley_items"]:
        if entry["user_id"] != owner:
            continue
        product = product_by_id(entry["product_id"])
        if not product:
            continue
        variant = variant_by_id(product, entry.get("variant_id"))
        mrp = round_money(variant["mrp"] if variant else product["mrp"])
        price = round_money(variant["selling_price"] if variant else product["selling_price"])
        stock = stock_for(product, variant)
        quantity = int(entry["quantity"])
        available = bool(product.get("is_active")) and (stock is None or stock >= quantity)
        has_unavailable = has_unavailable or not available
        line_mrp, line_total = round_money(mrp * quantity), round_money(price * quantity)
        subtotal_mrp += line_mrp
        subtotal_selling += line_total
        item_count += quantity
        items.append({
            "id": entry["id"], "product_id": product["id"],
            "variant_id": entry.get("variant_id"), "name": product["name"],
            "brand": product.get("brand", ""), "emoji": product.get("emoji", "🛒"),
            "image_url": product.get("image_url", ""),
            "unit": variant["unit_label"] if variant else product.get("unit", ""),
            "quantity": quantity, "mrp": mrp, "selling_price": price,
            "line_mrp": line_mrp, "line_total": line_total,
            "line_savings": max(0, round_money(line_mrp - line_total)),
            "discount_percent": round((line_mrp - line_total) / line_mrp * 100) if line_mrp else 0,
            "stock": stock, "is_active": bool(product.get("is_active")),
            "available": available,
        })
    subtotal_mrp, subtotal_selling = round_money(subtotal_mrp), round_money(subtotal_selling)
    evaluated, coupon_error = find_coupon(coupon_code, subtotal_selling) if items else (None, None)
    coupon_discount = evaluated["discount"] if evaluated else 0
    delivery_fee = DELIVERY_FEE if items and subtotal_selling < FREE_DELIVERY_THRESHOLD else 0
    handling_fee = HANDLING_FEE if items else 0
    product_discount = max(0, round_money(subtotal_mrp - subtotal_selling))
    final_amount = round_money(max(0, subtotal_selling - coupon_discount) + delivery_fee + handling_fee)
    return {
        "items": items, "item_count": item_count, "unique_count": len(items),
        "has_unavailable": has_unavailable,
        "bill": {
            "total_mrp": subtotal_mrp, "subtotal_selling": subtotal_selling,
            "product_discount": product_discount,
            "coupon_code": evaluated["code"] if evaluated else None,
            "coupon_discount": coupon_discount, "delivery_fee": delivery_fee,
            "free_delivery_threshold": FREE_DELIVERY_THRESHOLD,
            "free_delivery_left": max(0, round_money(FREE_DELIVERY_THRESHOLD - subtotal_selling)) if items else 0,
            "handling_fee": handling_fee, "final_amount": final_amount,
            "total_savings": round_money(product_discount + coupon_discount),
        },
        "coupon": evaluated, "coupon_error": coupon_error,
    }


def trolley_rows(owner: str) -> list[dict[str, Any]]:
    return [r for r in state()["trolley_items"] if r["user_id"] == owner]


def add_trolley_item(owner: str, product_id: Any, variant_id: Any, quantity: int) -> None:
    product = product_by_id(product_id)
    if not product or not product.get("is_active"):
        raise APIError("Product is unavailable.", 404)
    variant = variant_by_id(product, variant_id)
    if variant_id is not None and not variant:
        raise APIError("Selected pack size is invalid.")
    if variant_id is None:
        variant = next((v for v in product.get("variants", []) if v.get("is_default")), None)
        variant = variant or (product.get("variants") or [None])[0]
        variant_id = variant["id"] if variant else None
    stock = stock_for(product, variant)
    if stock is not None and stock <= 0:
        raise APIError("This item is currently out of stock.")
    rows = trolley_rows(owner)
    entry = next((
        row for row in rows
        if row["product_id"] == int(product_id) and row.get("variant_id") == variant_id
    ), None)
    if quantity <= 0:
        if entry:
            state()["trolley_items"].remove(entry)
        return
    if stock is not None and quantity > stock:
        raise APIError(f"Only {stock:g} left in stock.")
    if entry:
        entry["quantity"] = quantity
    else:
        rows_all = state()["trolley_items"]
        rows_all.append({
            "id": next_id(rows_all), "user_id": owner,
            "product_id": int(product_id), "variant_id": variant_id,
            "quantity": quantity,
        })


def validate_address(body: dict[str, Any]) -> dict[str, Any]:
    label = body.get("label") if body.get("label") in {"Home", "Work", "Other"} else "Other"
    full_name = str(body.get("full_name") or "").strip()
    mobile = normalize_mobile(body.get("mobile"))
    house_no = str(body.get("house_no") or "").strip()
    street, city, region = (
        str(body.get(key) or "").strip() for key in ("street", "city", "state")
    )
    pincode = re.sub(r"\D", "", str(body.get("pincode") or ""))
    checks = [
        (len(full_name) >= 2, "Please enter the recipient's full name."),
        (bool(mobile), "Please enter a valid 10-digit mobile number."),
        (bool(house_no), "Please enter the house or flat number."),
        (bool(street), "Please enter the street or locality."),
        (bool(city), "Please enter the city."),
        (bool(region), "Please enter the state."),
        (len(pincode) == 6, "Please enter a valid 6-digit PIN code."),
    ]
    for valid, message in checks:
        if not valid:
            raise APIError(message)
    return {
        "label": label, "full_name": full_name, "mobile": mobile,
        "house_no": house_no, "building": str(body.get("building") or "").strip(),
        "street": street, "city": city, "state": region, "pincode": pincode,
        "instructions": str(body.get("instructions") or "").strip()[:240],
    }


def active_addresses(user: dict[str, Any]) -> list[dict[str, Any]]:
    rows = [a for a in state()["addresses"] if a["user_id"] == user["id"]]
    rows.sort(key=lambda a: (not bool(a.get("is_default")), -int(a["id"])))
    return [dict(a) for a in rows]


def order_payload(order: dict[str, Any], include_phone: bool = False) -> dict[str, Any]:
    result = dict(order)
    result["payment_label"] = "Cash on Delivery"
    result["items"] = [dict(i) for i in order.get("items", [])]
    if not include_phone and order.get("status") not in {"Confirmed", "Preparing", "Out for Delivery"}:
        result["delivery_person_phone"] = ""
    return result


def create_order(user: dict[str, Any], body: dict[str, Any]) -> dict[str, Any]:
    if str(body.get("payment_method", "COD")).upper() != "COD":
        raise APIError("Only Cash on Delivery (COD) is accepted.", code="invalid_payment")
    address_id = int(body.get("address_id") or user.get("active_address_id") or 0)
    address = next((
        a for a in state()["addresses"]
        if a["id"] == address_id and a["user_id"] == user["id"]
    ), None)
    if not address:
        raise APIError("Please select a valid delivery address before placing your order.")
    trolley = build_trolley(g.owner, str(body.get("coupon_code") or ""))
    if not trolley["items"]:
        raise APIError("Your trolley is empty. Add groceries to place an order.")
    if trolley["has_unavailable"]:
        raise APIError("Some items in your trolley are unavailable or exceed available stock. Please update quantities.")
    if body.get("coupon_code") and trolley["coupon_error"]:
        raise APIError(trolley["coupon_error"])
    for item in trolley["items"]:
        product = product_by_id(item["product_id"])
        variant = variant_by_id(product, item["variant_id"])
        if variant and variant.get("stock") is not None:
            variant["stock"] = max(0, variant["stock"] - item["quantity"])
        if product and product.get("stock") is not None:
            product["stock"] = max(0, product["stock"] - item["quantity"])
    bill = trolley["bill"]
    created = now()
    order_id = next_id(state()["orders"])
    stamp = datetime.now(timezone.utc).strftime("%y%m%d")
    order = {
        "id": order_id, "order_number": f"DT{stamp}{secrets.randbelow(9000) + 1000}",
        "user_id": user["id"], "address": address_payload(address),
        "subtotal_mrp": bill["total_mrp"], "subtotal_selling": bill["subtotal_selling"],
        "product_discount": bill["product_discount"], "coupon_code": bill["coupon_code"],
        "coupon_discount": bill["coupon_discount"], "delivery_fee": bill["delivery_fee"],
        "handling_fee": bill["handling_fee"], "final_amount": bill["final_amount"],
        "total_savings": bill["total_savings"], "payment_method": "COD",
        "payment_label": "Cash on Delivery", "status": "Order Placed",
        "delivery_person_name": "", "delivery_person_phone": "",
        "created_at": created, "updated_at": created,
        "items": [{
            "product_id": i["product_id"], "variant_id": i["variant_id"],
            "product_name": i["name"], "brand": i["brand"], "unit": i["unit"],
            "emoji": i["emoji"], "image_url": i["image_url"],
            "quantity": i["quantity"], "mrp": i["mrp"],
            "selling_price": i["selling_price"], "line_total": i["line_total"],
        } for i in trolley["items"]],
    }
    state()["orders"].append(order)
    state()["trolley_items"] = [r for r in state()["trolley_items"] if r["user_id"] != g.owner]
    add_notification(
        user["id"], f"Order {order['order_number']} Confirmed",
        f"Your Cash on Delivery order of ₹{bill['final_amount']:g} has been placed.",
        related_order_id=order_id,
    )
    save_state()
    return order_payload(order)


def body_json() -> dict[str, Any]:
    value = request.get_json(silent=True)
    if not isinstance(value, dict):
        raise APIError("Request body must be a JSON object.")
    return value


@app.get("/")
def home():
    return send_from_directory(ROOT, "index.html")


@app.get("/api/config")
def api_config():
    return jsonify({
        "brand": "DailyTrolly", "environment": "python-demo",
        "dev_test_auth_mode": True, "support_phone": "",
        "free_delivery_threshold": FREE_DELIVERY_THRESHOLD,
        "delivery_fee": DELIVERY_FEE, "handling_fee": HANDLING_FEE,
        "payment_methods": ["COD"], "otp_resend_seconds": 30,
        "otp_ttl_seconds": 300, "dev_admin_hint": "9000000000",
    })


@app.get("/api/auth/me")
def auth_me():
    user = current_user()
    return jsonify({"authenticated": bool(user), "user": user_payload(user) if user else None})


@app.post("/api/auth/request-otp")
def auth_request_otp():
    mobile = normalize_mobile(body_json().get("mobile"))
    if not mobile:
        raise APIError("Please enter a valid 10-digit Indian mobile number.")
    code = f"{secrets.randbelow(1_000_000):06d}"
    session["pending_otp"] = {
        "mobile": mobile, "code": code,
        "expires": (datetime.now(timezone.utc) + timedelta(minutes=5)).timestamp(),
        "attempts": 0,
    }
    return jsonify({
        "sent": True, "mobile": mobile, "country_code": "+91",
        "expires_in": 300, "resend_in": 30, "dev_test_auth_mode": True,
        "dev_otp": code, "message": "Development mode: use the displayed 6-digit OTP.",
    })


@app.post("/api/auth/verify-otp")
def auth_verify_otp():
    body = body_json()
    mobile = normalize_mobile(body.get("mobile"))
    otp = re.sub(r"\D", "", str(body.get("otp") or ""))
    pending = session.get("pending_otp")
    if not mobile or len(otp) != 6:
        raise APIError("Enter a valid mobile number and 6-digit OTP.")
    if not pending or pending["mobile"] != mobile:
        raise APIError("No active OTP found. Please request a new OTP.", code="otp_missing")
    if pending["expires"] < datetime.now(timezone.utc).timestamp():
        session.pop("pending_otp", None)
        raise APIError("OTP has expired. Please request a new OTP.", code="otp_expired")
    if pending["attempts"] >= 5:
        raise APIError("Too many incorrect attempts. Please request a new OTP.", 429, "otp_locked")
    if otp != pending["code"]:
        pending["attempts"] += 1
        session["pending_otp"] = pending
        raise APIError(f"Incorrect OTP. {max(0, 5 - pending['attempts'])} attempt(s) remaining.", code="otp_invalid")
    session.pop("pending_otp", None)
    users = state()["users"]
    user = next((u for u in users if u["mobile"] == mobile), None)
    if not user:
        user = {
            "id": next_id(users), "name": "", "mobile": mobile,
            "role": "admin" if mobile == "9000000000" else "customer",
            "active_address_id": None, "created_at": now(),
        }
        users.append(user)
        add_notification(user["id"], "Welcome to DailyTrolly", "Browse grocery categories and enjoy Cash on Delivery checkout.", "welcome")
    elif mobile == "9000000000":
        user["role"] = "admin"
    old_owner = g.owner
    new_owner = f"user:{user['id']}"
    for guest_item in list(trolley_rows(old_owner)):
        existing = next((
            row for row in trolley_rows(new_owner)
            if row["product_id"] == guest_item["product_id"]
            and row.get("variant_id") == guest_item.get("variant_id")
        ), None)
        if existing:
            existing["quantity"] += guest_item["quantity"]
            state()["trolley_items"].remove(guest_item)
        else:
            guest_item["user_id"] = new_owner
    session["user_id"] = user["id"]
    save_state()
    return jsonify({"authenticated": True, "user": user_payload(user)})


@app.post("/api/auth/logout")
def auth_logout():
    session.pop("user_id", None)
    return jsonify({"ok": True})


@app.get("/api/categories")
def api_categories():
    return jsonify({"categories": state()["categories"]})


@app.get("/api/products/suggest")
def api_product_suggest():
    products = product_search(request.args.get("q", ""))
    return jsonify({
        "suggestions": [
            {"type": "product", "label": p["name"], "product_id": p["id"]}
            for p in products
        ],
        "products": products,
    })


@app.get("/api/products")
def api_products():
    products = filtered_products()
    return jsonify({"products": products, "count": len(products)})


@app.get("/api/products/<int:product_id>")
def api_product(product_id: int):
    product = product_by_id(product_id)
    if not product or not product.get("is_active"):
        raise APIError("Product not found.", 404)
    categories = {c["slug"]: c["name"] for c in state()["categories"]}
    related = [
        product_payload(p) for p in state()["products"]
        if p.get("is_active") and p["category_slug"] == product["category_slug"]
        and p["id"] != product_id
    ][:4]
    result = product_payload(product)
    result.update(category_name=categories.get(product["category_slug"], ""), related=related)
    return jsonify({"product": result})


@app.get("/api/coupons")
def api_coupons():
    return jsonify({"coupons": state()["coupons"]})


@app.get("/api/trolley")
def api_trolley():
    return jsonify(build_trolley(g.owner, request.args.get("coupon", "")))


@app.get("/api/addresses")
def api_addresses():
    user = require_user()
    addresses = active_addresses(user)
    return jsonify({
        "addresses": addresses,
        "active_address_id": user.get("active_address_id") or (addresses[0]["id"] if addresses else None),
    })


@app.get("/api/orders")
def api_orders():
    user = require_user()
    orders = [o for o in state()["orders"] if o["user_id"] == user["id"]]
    orders.sort(key=lambda o: -o["id"])
    return jsonify({"orders": [order_payload(o) for o in orders]})


@app.get("/api/orders/<int:order_id>")
def api_order(order_id: int):
    user = require_user()
    order = next((o for o in state()["orders"] if o["id"] == order_id and o["user_id"] == user["id"]), None)
    if not order:
        raise APIError("Order not found.", 404)
    return jsonify({"order": order_payload(order)})


@app.get("/api/notifications")
def api_notifications():
    user = require_user()
    rows = [n for n in state()["notifications"] if n["user_id"] == user["id"]]
    rows.sort(key=lambda n: -n["id"])
    return jsonify({"notifications": rows[:30]})


@app.get("/api/admin/overview")
def api_admin_overview():
    require_admin()
    products, orders = state()["products"], state()["orders"]
    return jsonify({
        "products_total": len(products),
        "active_deals": sum(1 for p in products if p.get("is_active") and p.get("is_deal")),
        "orders_total": len(orders),
        "revenue_cod": round_money(sum(o["final_amount"] for o in orders if o["status"] != "Cancelled")),
        "low_stock_count": sum(
            1 for p in products if p.get("is_active") and p.get("stock") is not None
            and float(p["stock"]) <= 15
        ),
    })


@app.get("/api/admin/products")
def api_admin_products():
    require_admin()
    products = sorted(state()["products"], key=lambda p: -p["id"])
    return jsonify({"products": [product_payload(p) for p in products]})


@app.get("/api/admin/orders")
def api_admin_orders():
    require_admin()
    users = {u["id"]: u for u in state()["users"]}
    orders = []
    for order in sorted(state()["orders"], key=lambda o: -o["id"]):
        user = users.get(order["user_id"], {})
        orders.append({
            **order_payload(order, include_phone=True),
            "customer_name": user.get("name") or "Customer",
            "customer_mobile": user.get("mobile", ""),
        })
    return jsonify({"orders": orders})


@app.post("/api/trolley/items")
def api_trolley_add():
    body = body_json()
    product = product_by_id(body.get("product_id"))
    if not product or not product.get("is_active"):
        raise APIError("Product is unavailable.", 404)
    raw_variant = body.get("variant_id")
    variant_id = int(raw_variant) if raw_variant not in (None, "", 0, "0") else None
    variant = variant_by_id(product, variant_id) if variant_id is not None else next(
        (v for v in product.get("variants", []) if v.get("is_default")),
        (product.get("variants") or [None])[0],
    )
    if variant_id is not None and not variant:
        raise APIError("Selected pack size is invalid.")
    if variant_id is None and variant:
        variant_id = variant["id"]
    entry = next((
        row for row in trolley_rows(g.owner)
        if row["product_id"] == int(body["product_id"]) and row.get("variant_id") == variant_id
    ), None)
    current = entry["quantity"] if entry else 0
    if body.get("delta") is not None:
        requested = current + int(body["delta"])
    elif body.get("quantity") is not None:
        requested = int(body["quantity"])
    else:
        requested = current + 1
    add_trolley_item(g.owner, body["product_id"], variant_id, requested)
    save_state()
    return jsonify(build_trolley(g.owner, str(body.get("coupon_code") or "")))


@app.post("/api/coupons/validate")
def api_coupon_validate():
    body = body_json()
    trolley = build_trolley(g.owner, str(body.get("code") or ""))
    if trolley["coupon_error"]:
        raise APIError(trolley["coupon_error"], code="coupon_invalid")
    if not trolley["coupon"]:
        raise APIError("Please enter a coupon code.")
    return jsonify(trolley)


@app.post("/api/addresses")
def api_address_create():
    user = require_user()
    data = validate_address(body_json())
    existing = active_addresses(user)
    body = request.get_json()
    is_default = bool(body.get("is_default")) or not existing
    if is_default:
        for address in state()["addresses"]:
            if address["user_id"] == user["id"]:
                address["is_default"] = False
    addresses = state()["addresses"]
    address = {"id": next_id(addresses), "user_id": user["id"], **data, "is_default": is_default}
    addresses.append(address)
    if is_default or not user.get("active_address_id"):
        user["active_address_id"] = address["id"]
    save_state()
    return jsonify({"address": address_payload(address), "active_address_id": address["id"]})


@app.post("/api/addresses/<int:address_id>/<action>")
def api_address_select(address_id: int, action: str):
    if action not in {"default", "select"}:
        raise APIError("Endpoint not found.", 404, "not_found")
    user = require_user()
    address = next((
        a for a in state()["addresses"]
        if a["id"] == address_id and a["user_id"] == user["id"]
    ), None)
    if not address:
        raise APIError("Address not found.", 404)
    if action == "default":
        for other in state()["addresses"]:
            if other["user_id"] == user["id"]:
                other["is_default"] = False
        address["is_default"] = True
    user["active_address_id"] = address["id"]
    save_state()
    return jsonify(
        {"ok": True, "active_address": address_payload(address)}
        if action == "select"
        else {"ok": True, "active_address_id": address["id"]}
    )


@app.post("/api/orders")
def api_order_create():
    order = create_order(require_user(), body_json())
    return jsonify({"order": order})


@app.post("/api/orders/<int:order_id>/reorder")
def api_order_reorder(order_id: int):
    user = require_user()
    order = next((o for o in state()["orders"] if o["id"] == order_id and o["user_id"] == user["id"]), None)
    if not order:
        raise APIError("Order not found.", 404)
    added, unavailable = [], []
    for item in order["items"]:
        product = product_by_id(item["product_id"])
        if not product or not product.get("is_active"):
            unavailable.append(item["product_name"])
            continue
        variant = variant_by_id(product, item.get("variant_id"))
        stock = stock_for(product, variant)
        if stock is not None and stock <= 0:
            unavailable.append(item["product_name"])
            continue
        existing = next((
            row for row in trolley_rows(g.owner)
            if row["product_id"] == product["id"]
            and row.get("variant_id") == (variant.get("id") if variant else None)
        ), None)
        quantity = int(item["quantity"]) + (existing["quantity"] if existing else 0)
        if stock is not None:
            quantity = min(int(stock), quantity)
        add_trolley_item(g.owner, product["id"], variant.get("id") if variant else None, quantity)
        added.append(product["name"])
    save_state()
    return jsonify({**build_trolley(g.owner), "reordered_items": added, "unavailable_items": unavailable})


@app.post("/api/notifications/read-all")
def api_notifications_read():
    user = require_user()
    for notification in state()["notifications"]:
        if notification["user_id"] == user["id"]:
            notification["is_read"] = True
    save_state()
    return jsonify({"ok": True})


def validate_product(body: dict[str, Any], product: dict[str, Any] | None = None) -> dict[str, Any]:
    name = str(body.get("name", (product or {}).get("name", ""))).strip()
    category = str(body.get("category_slug", (product or {}).get("category_slug", ""))).strip()
    unit = str(body.get("unit", (product or {}).get("unit", ""))).strip()
    mrp = round_money(body.get("mrp", (product or {}).get("mrp")))
    price = round_money(body.get("selling_price", (product or {}).get("selling_price")))
    if not name or not category or not unit or mrp <= 0 or price <= 0 or price > mrp:
        raise APIError("Please provide valid name, category, unit, MRP, and selling price (<= MRP).")
    if not any(c["slug"] == category for c in state()["categories"]):
        raise APIError("Choose a valid product category.")
    return {
        "name": name, "category_slug": category, "unit": unit, "mrp": mrp,
        "selling_price": price,
        "brand": str(body.get("brand", (product or {}).get("brand", ""))).strip(),
        "description": str(body.get("description", (product or {}).get("description", ""))).strip(),
        "image_url": str(body.get("image_url", (product or {}).get("image_url", ""))).strip(),
        "emoji": str(body.get("emoji", (product or {}).get("emoji", "🛒"))).strip()[:4],
        "stock": max(0, float(body.get("stock", (product or {}).get("stock") or 0))),
        "is_deal": bool(body.get("is_deal", (product or {}).get("is_deal", False))),
        "is_active": bool(body.get("is_active", (product or {}).get("is_active", True))),
        "keywords": str(body.get("keywords", (product or {}).get("keywords", ""))).strip(),
    }


@app.post("/api/admin/products")
def api_admin_product_create():
    require_admin()
    body = body_json()
    values = validate_product(body)
    products = state()["products"]
    variant_id = max(
        (int(v["id"]) for p in products for v in p.get("variants", [])),
        default=0,
    ) + 1
    mrp, price = values["mrp"], values["selling_price"]
    product = {
        "id": next_id(products), "sku": f"DT-{secrets.token_hex(3).upper()}",
        **values, "created_at": now(), "updated_at": now(),
        "variants": [{
            "id": variant_id, "unit_label": values["unit"], "mrp": mrp,
            "selling_price": price, "savings": round_money(mrp - price),
            "discount_percent": round((mrp - price) / mrp * 100),
            "stock": values["stock"], "is_default": True,
        }],
    }
    products.append(product)
    save_state()
    return jsonify({"product": product_payload(product)})


@app.put("/api/admin/products/<int:product_id>")
def api_admin_product_update(product_id: int):
    require_admin()
    product = product_by_id(product_id)
    if not product:
        raise APIError("Product not found.", 404)
    values = validate_product(body_json(), product)
    product.update(values, updated_at=now())
    variant = next((v for v in product.get("variants", []) if v.get("is_default")), None)
    variant = variant or (product.get("variants") or [None])[0]
    if variant:
        variant.update(
            unit_label=product["unit"], mrp=product["mrp"],
            selling_price=product["selling_price"], stock=product["stock"],
        )
    save_state()
    return jsonify({"product": product_payload(product)})


@app.post("/api/admin/upload")
def api_admin_upload():
    require_admin()
    body = body_json()
    filename = str(body.get("filename") or "")
    extension = Path(filename).suffix.lower()
    if extension not in {".png", ".jpg", ".jpeg", ".webp", ".gif"}:
        raise APIError("Unsupported image format. Use PNG, JPG, WEBP, or GIF.")
    data_url = str(body.get("data_url") or "")
    match = re.fullmatch(r"data:image/(png|jpeg|jpg|webp|gif);base64,([A-Za-z0-9+/=]+)", data_url)
    if not match:
        raise APIError("Invalid image data.")
    try:
        payload = base64.b64decode(match.group(2), validate=True)
    except ValueError as exc:
        raise APIError("Invalid image data.") from exc
    if not payload or len(payload) > 3 * 1024 * 1024:
        raise APIError("Image must be under 3 MB.")
    signatures = {
        "png": payload.startswith(b"\x89PNG\r\n\x1a\n"),
        "jpeg": payload.startswith(b"\xff\xd8\xff"),
        "jpg": payload.startswith(b"\xff\xd8\xff"),
        "gif": payload.startswith((b"GIF87a", b"GIF89a")),
        "webp": payload.startswith(b"RIFF") and payload[8:12] == b"WEBP",
    }
    if not signatures.get(match.group(1), False):
        raise APIError("Image content does not match its file type.")
    UPLOADS.mkdir(parents=True, exist_ok=True)
    saved_name = f"{uuid.uuid4().hex}{extension}"
    (UPLOADS / saved_name).write_bytes(payload)
    return jsonify({"image_url": f"/static/uploads/{saved_name}"})


@app.put("/api/addresses/<int:address_id>")
def api_address_update(address_id: int):
    user = require_user()
    address = next((
        a for a in state()["addresses"]
        if a["id"] == address_id and a["user_id"] == user["id"]
    ), None)
    if not address:
        raise APIError("Address not found.", 404)
    body = body_json()
    data = validate_address(body)
    is_default = bool(body.get("is_default", address.get("is_default")))
    if is_default:
        for other in state()["addresses"]:
            if other["user_id"] == user["id"]:
                other["is_default"] = False
    address.update(data, is_default=is_default)
    save_state()
    return jsonify({"address": address_payload(address)})


@app.patch("/api/profile")
def api_profile_update():
    user = require_user()
    name = str(body_json().get("name") or "").strip()[:80]
    if len(name) < 2:
        raise APIError("Please enter a valid full name.")
    user["name"] = name
    save_state()
    return jsonify({"user": user_payload(user)})


@app.patch("/api/trolley/items/<int:item_id>")
def api_trolley_update(item_id: int):
    body = body_json()
    entry = next((
        row for row in trolley_rows(g.owner) if row["id"] == item_id
    ), None)
    if not entry:
        raise APIError("Trolley item not found.", 404)
    product = product_by_id(entry["product_id"])
    variant = variant_by_id(product, entry.get("variant_id"))
    stock = stock_for(product, variant)
    quantity = int(body.get("quantity") or 0)
    if stock is not None and quantity > stock:
        raise APIError(f"Only {stock:g} left in stock.")
    add_trolley_item(g.owner, entry["product_id"], entry.get("variant_id"), quantity)
    save_state()
    return jsonify(build_trolley(g.owner, str(body.get("coupon_code") or "")))


@app.patch("/api/admin/orders/<int:order_id>")
def api_admin_order_update(order_id: int):
    require_admin()
    order = next((o for o in state()["orders"] if o["id"] == order_id), None)
    if not order:
        raise APIError("Order not found.", 404)
    body = body_json()
    statuses = {"Order Placed", "Confirmed", "Preparing", "Out for Delivery", "Delivered", "Cancelled"}
    status = str(body.get("status", order["status"])).strip()
    if status not in statuses:
        raise APIError("Invalid order status.")
    previous = order["status"]
    order.update(
        status=status,
        delivery_person_name=str(body.get("delivery_person_name", order.get("delivery_person_name", ""))).strip(),
        delivery_person_phone=str(body.get("delivery_person_phone", order.get("delivery_person_phone", ""))).strip(),
        updated_at=now(),
    )
    if status != previous:
        add_notification(
            order["user_id"], f"Order {order['order_number']} Update",
            f"Status changed to {status}.", related_order_id=order["id"],
        )
    save_state()
    return jsonify({"order": order_payload(order, include_phone=True)})


@app.delete("/api/trolley")
def api_trolley_clear():
    state()["trolley_items"] = [r for r in state()["trolley_items"] if r["user_id"] != g.owner]
    save_state()
    return jsonify(build_trolley(g.owner))


@app.delete("/api/trolley/items/<int:item_id>")
def api_trolley_remove(item_id: int):
    state()["trolley_items"] = [
        r for r in state()["trolley_items"]
        if not (r["id"] == item_id and r["user_id"] == g.owner)
    ]
    save_state()
    return jsonify(build_trolley(g.owner))


@app.delete("/api/addresses/<int:address_id>")
def api_address_delete(address_id: int):
    user = require_user()
    state()["addresses"] = [
        a for a in state()["addresses"]
        if not (a["id"] == address_id and a["user_id"] == user["id"])
    ]
    if user.get("active_address_id") == address_id:
        addresses = active_addresses(user)
        user["active_address_id"] = addresses[0]["id"] if addresses else None
    save_state()
    return jsonify({"ok": True})


if __name__ == "__main__":
    app.run(
        host=os.environ.get("DAILYTROLLY_HOST", "127.0.0.1"),
        port=int(os.environ.get("DAILYTROLLY_PORT", "5000")),
        debug=False,
        threaded=True,
    )
