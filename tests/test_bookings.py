"""Booking forms post to our own /api/enquiry: saved in Postgres, shown in
/admin/bookings, and emailed to the owner through Resend."""
from pathlib import Path

import pytest

from conftest import csrf_of  # noqa: F401  (fixture helper)

ROOT = Path(__file__).resolve().parent.parent

GOOD = {"subject": "New airport transfer booking from Ann",
        "fields": [["Service", "Airport transfer"], ["Name", "Ann <b>Lee</b>"],
                   ["Email", "ann@example.com"], ["Phone", "+353 87 000 0000"]],
        "_honey": ""}


@pytest.fixture
def sent(app):
    out = []
    app.extensions["mailer"] = out.append
    return out


def post(client, body, **kw):
    return client.post("/api/enquiry", json=body, **kw)


def test_enquiry_saved_and_emailed(client, app, sent):
    r = post(client, GOOD)
    assert r.status_code == 200 and r.get_json() == {"success": True}
    rows = app.extensions["store"].list_enquiries()
    assert len(rows) == 1
    row = rows[0]
    assert row["subject"] == GOOD["subject"]
    assert row["fields"] == GOOD["fields"]
    assert row["reply_to"] == "ann@example.com"
    assert row["email_status"] == "sent"
    assert len(sent) == 2                               # owner + customer copy
    msg = sent[0]
    assert msg["subject"] == GOOD["subject"]
    assert msg["reply_to"] == "ann@example.com"
    assert msg["to"]                                    # some recipient
    assert "Name: Ann <b>Lee</b>" in msg["text"]
    assert "Ann &lt;b&gt;Lee&lt;/b&gt;" in msg["html"] and "<b>Lee" not in msg["html"]


def test_recipients_from_config(store, tmp_path):
    from server.app import create_app
    a = create_app(store, tmp_path / "s", admin_password="correct-horse-battery",
                   secret_key="k", testing=True,
                   bookings_to="booking@bchgroup.ie, other@example.com")
    out = []
    a.extensions["mailer"] = out.append
    assert post(a.test_client(), GOOD).status_code == 200
    assert out[0]["to"] == ["booking@bchgroup.ie", "other@example.com"]


def test_recipient_defaults_to_site_email(client, app, sent):
    post(client, GOOD)
    assert sent[0]["to"] == [app.extensions["publisher"].content()["settings"]["email"]]


def test_no_reply_to_without_valid_email(client, app, sent):
    body = {**GOOD, "fields": [["Name", "Bob"], ["Email", "not-an-email\nBcc: x@y.z"]]}
    assert post(client, body).status_code == 200
    assert "reply_to" not in sent[0]
    assert app.extensions["store"].list_enquiries()[0]["reply_to"] is None


def test_honeypot_pretends_success(client, app, sent):
    r = post(client, {**GOOD, "_honey": "spam"})
    assert r.status_code == 200 and r.get_json() == {"success": True}
    assert app.extensions["store"].list_enquiries() == [] and sent == []


@pytest.mark.parametrize("body", [
    {}, {"subject": "x"}, {"subject": "x", "fields": []},
    {"subject": "x", "fields": "nope"},
    {"subject": "x", "fields": [["a"]]},
    {"subject": "x", "fields": [["a", 5]]},
    {"subject": "x" * 201, "fields": [["a", "b"]]},
    {"subject": "x", "fields": [["a" * 61, "b"]]},
    {"subject": "x", "fields": [["a", "b" * 2001]]},
    {"subject": "x", "fields": [["a", "b"]] * 41},
])
def test_bad_payload_rejected(client, app, sent, body):
    assert post(client, body).status_code == 400
    assert app.extensions["store"].list_enquiries() == [] and sent == []


def test_non_json_rejected(client, sent):
    assert client.post("/api/enquiry", data="x=1").status_code == 400


def test_email_failure_still_saves(client, app):
    def boom(_msg):
        raise RuntimeError("resend down")
    app.extensions["mailer"] = boom
    r = post(client, GOOD)
    assert r.status_code == 200 and r.get_json() == {"success": True}
    assert app.extensions["store"].list_enquiries()[0]["email_status"] == "failed"


def test_no_mailer_configured_still_saves(client, app):
    app.extensions["mailer"] = None
    assert post(client, GOOD).status_code == 200
    assert app.extensions["store"].list_enquiries()[0]["email_status"] == "not_configured"


def test_rate_limited(client, app, sent):
    codes = [post(client, GOOD).status_code for _ in range(7)]
    assert codes[:5] == [200] * 5 and codes[-1] == 429
    assert len(app.extensions["store"].list_enquiries()) == 5


def test_cross_origin_rejected(client, app, sent):
    r = post(client, GOOD, headers={"Origin": "https://evil.example"})
    assert r.status_code == 403
    assert app.extensions["store"].list_enquiries() == []


def test_resend_payload(monkeypatch):
    """The Resend call: right URL, bearer key, JSON body; errors raise."""
    import json
    from server import bookings
    seen = {}

    class Resp:
        status = 200
        def read(self): return b'{"id":"x"}'
        def __enter__(self): return self
        def __exit__(self, *a): return False

    def fake(req, timeout):
        seen["url"], seen["auth"] = req.full_url, req.headers["Authorization"]
        seen["body"] = json.loads(req.data)
        return Resp()
    monkeypatch.setattr(bookings.urllib.request, "urlopen", fake)
    bookings.send_resend("re_test", "BCH <website@bchgroup.ie>",
                         {"to": ["a@b.ie"], "subject": "s", "text": "t", "html": "h"})
    assert seen["url"] == "https://api.resend.com/emails"
    assert seen["auth"] == "Bearer re_test"
    assert seen["body"]["from"] == "BCH <website@bchgroup.ie>" and seen["body"]["to"] == ["a@b.ie"]


# ── Admin ────────────────────────────────────────────────────────────────────

def test_admin_bookings_requires_login(client):
    r = client.get("/admin/bookings")
    assert r.status_code in (302, 303) and "/admin/login" in r.headers["Location"]


def test_admin_lists_newest_first_escaped(client, app, logged_in, sent):
    post(client, GOOD)
    post(client, {**GOOD, "subject": "Second one"})
    h = logged_in.get("/admin/bookings").get_data(as_text=True)
    assert h.index("Second one") < h.index(GOOD["subject"])
    assert "Ann &lt;b&gt;Lee&lt;/b&gt;" in h and "<b>Lee" not in h
    assert 'href="mailto:ann@example.com"' in h


def test_admin_shows_email_failure(client, app, logged_in):
    app.extensions["mailer"] = None
    post(client, GOOD)
    h = logged_in.get("/admin/bookings").get_data(as_text=True)
    assert "Email not sent" in h


def test_admin_delete(client, app, logged_in, sent):
    from conftest import csrf_of
    post(client, GOOD)
    eid = app.extensions["store"].list_enquiries()[0]["id"]
    r = logged_in.post(f"/admin/bookings/{eid}/delete", data={"csrf": csrf_of(logged_in)})
    assert r.status_code in (302, 303)
    assert app.extensions["store"].list_enquiries() == []


def test_dashboard_links_bookings(logged_in):
    assert 'href="/admin/bookings"' in logged_in.get("/admin/").get_data(as_text=True)


# ── Site ─────────────────────────────────────────────────────────────────────

def test_forms_post_to_own_server():
    js = (ROOT / "js/main.js").read_text()
    assert "formsubmit" not in js.lower()
    assert "'/api/enquiry'" in js


def test_privacy_names_resend_not_formsubmit(tmp_path):
    import build
    from content import default_content, merge
    build.build_site(merge(default_content(), {}), tmp_path)
    h = (tmp_path / "privacy.html").read_text()
    assert "Resend" in h and "FormSubmit" not in h


# ── Customer confirmation ────────────────────────────────────────────────────

def test_customer_gets_confirmation(client, app, sent):
    post(client, GOOD)
    assert len(sent) == 2
    owner, customer = sent
    assert customer["to"] == ["ann@example.com"]
    assert "received" in customer["subject"].lower()
    assert "Airport transfer" in customer["text"]            # copy of their request
    assert customer["reply_to"] == owner["to"][0]            # replies reach the owner
    assert "Ann &lt;b&gt;Lee&lt;/b&gt;" in customer["html"] and "<b>Lee" not in customer["html"]


def test_no_confirmation_without_customer_email(client, app, sent):
    post(client, {**GOOD, "fields": [["Name", "Bob"], ["Phone", "087"]]})
    assert len(sent) == 1


def test_confirmation_failure_does_not_affect_status(client, app):
    calls = []
    def flaky(msg):
        calls.append(msg)
        if len(calls) == 2:
            raise RuntimeError("customer address bounced")
    app.extensions["mailer"] = flaky
    assert post(client, GOOD).status_code == 200
    assert app.extensions["store"].list_enquiries()[0]["email_status"] == "sent"


# ── Editable confirmation wording + logo ─────────────────────────────────────

def test_confirmation_texts_registered():
    import texts
    d = texts.all_text_defaults()
    for key in ("email.subject", "email.intro", "email.request_heading", "email.signoff"):
        assert d[key]["group"] == "Booking emails", key
        assert d[key]["default"].strip(), key


def _with_texts(app, overrides):
    pub = app.extensions["publisher"]
    orig = pub.content
    def content():
        c = orig()
        c["texts"] = {**c.get("texts", {}), **overrides}
        return c
    pub.content = content


def test_confirmation_uses_owner_wording(client, app, sent):
    _with_texts(app, {"email.subject": "Thanks from <BCH>",
                      "email.intro": "Hello!\n\nRing [phone] or write to [email] & we'll help.",
                      "email.request_heading": "Your trip",
                      "email.signoff": "Cheers,\nThe BCH team"})
    post(client, GOOD)
    customer = sent[1]
    s = app.extensions["publisher"].content()["settings"]
    assert customer["subject"] == "Thanks from <BCH>"
    h, t = customer["html"], customer["text"]
    assert "<p>Hello!</p>" in h.replace(' style="font:15px/1.5 sans-serif;margin:0 0 12px"', "")
    assert f"Ring {s['phone_display']} or write to {s['email']} &amp; we'll help." in h
    assert "Your trip" in h and "Cheers,<br>The BCH team" in h
    assert "&lt;BCH&gt;" not in t and "Hello!\n\nRing " in t and "Cheers,\nThe BCH team" in t
    assert "[phone]" not in t + h and "[email]" not in t + h


def test_confirmation_default_wording(client, app, sent):
    post(client, GOOD)
    customer = sent[1]
    phone = app.extensions["publisher"].content()["settings"]["phone_display"]
    assert customer["subject"] == "We've received your request – BCH Group"
    assert f"call us on {phone}" in customer["text"]


def test_confirmation_has_logo_on_top(client, app, sent):
    post(client, GOOD, base_url="https://www.bchgroup.ie")
    h = sent[1]["html"]
    assert '<img src="https://www.bchgroup.ie/images/logo.png"' in h
    assert 'alt="BCH Group"' in h
    assert h.index("logo.png") < h.index("Airport transfer")
