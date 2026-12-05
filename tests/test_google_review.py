"""'Review us on Google' button: hidden until the owner pastes their review link
in /admin > Contact, then in every footer and on the Help page."""
from pathlib import Path

import build
from content import default_content, merge
from tests.conftest import csrf_of

REVIEW = "https://g.page/r/CQx1AbC-dEfGhIjK/review"


def _build(tmp_path, settings=None):
    c = merge(default_content(), {"settings": {**default_content()["settings"], **(settings or {})}})
    build.build_site(c, tmp_path)
    return tmp_path


def test_hidden_by_default(tmp_path):
    out = _build(tmp_path)
    for p in Path(out).rglob("*.html"):
        assert "Review us on Google" not in p.read_text(), p


def test_shown_in_every_footer_and_help(tmp_path):
    out = _build(tmp_path, {"google_review_url": REVIEW})
    link = f'<a class="review-link" href="{REVIEW}" target="_blank" rel="noopener">Review us on Google</a>'
    for p in Path(out).rglob("*.html"):
        h = p.read_text()
        assert link in h[h.index('class="site-footer'):], p
    help_h = (out / "help.html").read_text()
    contact = help_h[help_h.index('id="contact"'):]
    assert f'class="btn btn-quiet review-link" href="{REVIEW}"' in contact


def test_link_is_escaped(tmp_path):
    out = _build(tmp_path, {"google_review_url": 'https://g.page/r/x?a=1&b=2'})
    assert 'href="https://g.page/r/x?a=1&amp;b=2"' in (out / "index.html").read_text()


def _form(**over):
    d = {"phone": "+353 87 033 0046", "phone_display": "087 033 0046",
         "email": "old@example.com", "whatsapp_number": "353870330046"}
    d.update(over)
    return d


def test_admin_sets_and_clears_review_link(app, logged_in):
    pub = app.extensions["publisher"]
    email = pub.content()["settings"]["email"]
    assert 'name="google_review_url"' in logged_in.get("/admin/contact").get_data(as_text=True)
    r = logged_in.post("/admin/contact", data={"csrf": csrf_of(logged_in),
                                               **_form(email=email, google_review_url=REVIEW)})
    assert r.status_code == 302
    assert pub.content()["settings"]["google_review_url"] == REVIEW
    assert "Review us on Google" in logged_in.get("/index.html").get_data(as_text=True)
    logged_in.post("/admin/contact", data={"csrf": csrf_of(logged_in),
                                           **_form(email=email, google_review_url="")})
    assert "Review us on Google" not in logged_in.get("/index.html").get_data(as_text=True)


def test_admin_rejects_non_google_link(app, logged_in):
    pub = app.extensions["publisher"]
    email = pub.content()["settings"]["email"]
    r = logged_in.post("/admin/contact", data={"csrf": csrf_of(logged_in),
                                               **_form(email=email, google_review_url="https://evil.example/x")})
    assert r.status_code == 200 and "Google review link" in r.get_data(as_text=True)
    assert not pub.content()["settings"].get("google_review_url")


def test_accepts_common_google_link_forms():
    from server.admin.settings import _GOOGLE_REVIEW
    for ok in ("https://g.page/r/CQx1AbC/review", "https://maps.app.goo.gl/AbCd123",
               "https://search.google.com/local/writereview?placeid=ChIJ123",
               "https://www.google.com/maps/place/BCH+Group", "https://www.google.ie/search?q=bch"):
        assert _GOOGLE_REVIEW.match(ok), ok
    for bad in ("http://g.page/r/x", "https://g.page.evil.com/x", "https://evil.com/g.page/r",
                'https://g.page/r/x"onclick', "javascript:alert(1)"):
        assert not _GOOGLE_REVIEW.match(bad), bad


def test_older_form_without_field_keeps_link(app, logged_in):
    pub = app.extensions["publisher"]
    email = pub.content()["settings"]["email"]
    logged_in.post("/admin/contact", data={"csrf": csrf_of(logged_in),
                                           **_form(email=email, google_review_url=REVIEW)})
    logged_in.post("/admin/contact", data={"csrf": csrf_of(logged_in),
                                           **_form(email=email, phone_display="087 111 2222")})
    assert pub.content()["settings"]["google_review_url"] == REVIEW
