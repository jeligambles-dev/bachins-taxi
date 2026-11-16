"""Booking and enquiry forms: POST /api/enquiry.

Every valid request is saved first (so nothing is lost), then emailed to the
owner through Resend, and a confirmation copy goes to the customer when they
gave an email address. Email failures never fail the request: the booking is
in /admin/bookings either way, with its email status.
"""
import html
import json
import logging
import re
import urllib.error
import urllib.request
from functools import partial
from urllib.parse import urlparse

from flask import Blueprint, current_app, jsonify, request

from server.places import RateLimiter

log = logging.getLogger("bch.bookings")
bp = Blueprint("bookings", __name__)

RESEND_URL = "https://api.resend.com/emails"
TIMEOUT = 8
DEFAULT_FROM = "BCH Group <website@bchgroup.ie>"
MAX_FIELDS, MAX_LABEL, MAX_VALUE, MAX_SUBJECT = 40, 60, 2000, 200
EMAIL_RE = re.compile(r"^[^@\s<>,;\"]{1,64}@[A-Za-z0-9.-]{1,190}\.[A-Za-z]{2,24}$")


class MailError(Exception):
    pass


def send_resend(api_key, sender, msg):
    """Send one email through Resend. `msg` has to, subject, text, html and
    optionally reply_to. Raises MailError on any failure."""
    body = {"from": sender, **msg}
    req = urllib.request.Request(
        RESEND_URL, data=json.dumps(body).encode(), method="POST",
        headers={"Authorization": f"Bearer {api_key}",
                 "Content-Type": "application/json",
                 "User-Agent": "bch-group-site"})
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT) as resp:
            resp.read()
    except urllib.error.HTTPError as e:
        raise MailError(f"HTTP {e.code}") from None
    except (urllib.error.URLError, OSError, ValueError) as e:
        raise MailError(type(e).__name__) from None


def _json(payload, status=200):
    resp = jsonify(payload)
    resp.status_code = status
    resp.headers["Cache-Control"] = "no-store"
    return resp


def _parse(data):
    """(subject, fields) from the posted JSON, or None if it is not valid."""
    if not isinstance(data, dict):
        return None
    subject, fields = data.get("subject"), data.get("fields")
    if not isinstance(subject, str) or not (1 <= len(subject.strip()) <= MAX_SUBJECT):
        return None
    if not isinstance(fields, list) or not (1 <= len(fields) <= MAX_FIELDS):
        return None
    out = []
    for f in fields:
        if not (isinstance(f, list) and len(f) == 2
                and all(isinstance(x, str) for x in f)):
            return None
        label, value = f[0].strip(), f[1].strip()
        if not (1 <= len(label) <= MAX_LABEL) or len(value) > MAX_VALUE:
            return None
        out.append([label, value])
    return " ".join(subject.split()), out


def _customer_email(fields):
    for label, value in fields:
        if label.lower() == "email" and EMAIL_RE.match(value):
            return value
    return None


def _table(fields):
    rows = "".join(
        f'<tr><th align="left" style="padding:4px 12px 4px 0;vertical-align:top">'
        f'{html.escape(k)}</th><td style="padding:4px 0;white-space:pre-wrap">'
        f'{html.escape(v)}</td></tr>' for k, v in fields)
    return f'<table style="font:15px/1.4 sans-serif;border-collapse:collapse">{rows}</table>'


def _lines(fields):
    return "\n".join(f"{k}: {v}" for k, v in fields)


def owner_message(subject, fields, to, reply_to):
    msg = {"to": to, "subject": subject,
           "text": _lines(fields) + "\n\nAlso saved in /admin/bookings.",
           "html": f"<p style=\"font:15px sans-serif\">{html.escape(subject)}</p>"
                   + _table(fields)
                   + '<p style="font:13px sans-serif;color:#666">Also saved in /admin/bookings.</p>'}
    if reply_to:
        msg["reply_to"] = reply_to
    return msg


P = 'style="font:15px/1.5 sans-serif;margin:0 0 12px"'


def _wording(content, key):
    """The owner's text for `key` (admin > Text > Booking emails), else the default."""
    from texts import TEXTS
    v = content.get("texts", {}).get(key)
    return v if isinstance(v, str) and v.strip() else TEXTS[key][2]


def _fill(text, settings):
    phone = settings.get("phone_display") or settings.get("phone") or ""
    return text.replace("[phone]", phone).replace("[email]", settings.get("email") or "")


def _paras(text):
    """Blank-line separated paragraphs as escaped <p>s; single newlines become <br>."""
    out = []
    for block in text.replace("\r\n", "\n").split("\n\n"):
        if block.strip():
            out.append(f"<p {P}>" + "<br>".join(html.escape(x, quote=False) for x in block.strip().split("\n")) + "</p>")
    return "".join(out)


def customer_message(fields, customer, owner_to, content, logo_url):
    settings = content.get("settings", {})
    w = {k: _fill(_wording(content, "email." + k), settings)
         for k in ("subject", "intro", "request_heading", "signoff")}
    header = (f'<div style="background:#0b0b0c;padding:20px 24px;border-radius:8px 8px 0 0">'
              f'<img src="{html.escape(logo_url)}" alt="BCH Group" width="180" '
              f'style="display:block;width:180px;max-width:60%;height:auto;border:0"></div>')
    body = (_paras(w["intro"])
            + f'<p {P}><strong>{html.escape(w["request_heading"], quote=False)}</strong></p>'
            + _table(fields)
            + '<div style="height:16px"></div>' + _paras(w["signoff"]))
    msg = {"to": [customer],
           "subject": " ".join(w["subject"].split()),
           "text": f'{w["intro"]}\n\n{w["request_heading"]}:\n{_lines(fields)}\n\n{w["signoff"]}',
           "html": '<div style="max-width:600px;margin:0 auto;color:#1a1a1a">' + header
                   + f'<div style="padding:24px;background:#ffffff;border:1px solid #e5e5e5;border-top:0;border-radius:0 0 8px 8px">{body}</div></div>'}
    if owner_to:
        msg["reply_to"] = owner_to[0]
    return msg


def recipients():
    cfg = current_app.config.get("BOOKINGS_TO") or ""
    to = [a.strip() for a in cfg.split(",") if a.strip()]
    if not to:
        email = current_app.extensions["publisher"].content().get("settings", {}).get("email")
        to = [email] if email else []
    return to


@bp.post("/api/enquiry")
def enquiry():
    origin = request.headers.get("Origin")
    if origin and urlparse(origin).netloc != request.host:
        return _json({"error": "forbidden"}, 403)
    data = request.get_json(silent=True)
    if isinstance(data, dict) and data.get("_honey"):
        return _json({"success": True})          # bots get no signal
    parsed = _parse(data)
    if parsed is None:
        return _json({"error": "bad_request"}, 400)
    if not current_app.extensions["enquiry_limiter"].allow("enquiry", request.remote_addr or "?"):
        return _json({"error": "rate_limited"}, 429)
    subject, fields = parsed
    customer = _customer_email(fields)
    store = current_app.extensions["store"]
    eid = store.add_enquiry(subject, fields, customer)

    mailer = current_app.extensions.get("mailer")
    to = recipients()
    if not mailer or not to:
        status = "not_configured"
    else:
        try:
            mailer(owner_message(subject, fields, to, customer))
            status = "sent"
        except Exception:
            log.exception("booking email to owner failed (enquiry %s)", eid)
            status = "failed"
        if customer:
            content = current_app.extensions["publisher"].content()
            logo = request.url_root.rstrip("/") + "/images/logo.png"
            try:
                mailer(customer_message(fields, customer, to, content, logo))
            except Exception:
                log.warning("confirmation email to customer failed (enquiry %s)", eid)
    store.set_enquiry_email_status(eid, status)
    return _json({"success": True})


def init_app(app, api_key=None, bookings_to=None, sender=None):
    app.config["BOOKINGS_TO"] = bookings_to or ""
    app.extensions["enquiry_limiter"] = RateLimiter({"enquiry": 5})
    app.extensions["mailer"] = (partial(send_resend, api_key, sender or DEFAULT_FROM)
                                if api_key else None)
    app.register_blueprint(bp)
