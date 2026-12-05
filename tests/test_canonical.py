"""Google should only ever see www.bchgroup.ie."""
import build
from content import default_content, merge


def test_build_points_google_at_bchgroup(tmp_path):
    build.build_site(merge(default_content(), {}), tmp_path)
    home = (tmp_path / "index.html").read_text()
    assert '<link rel="canonical" href="https://www.bchgroup.ie/">' in home
    assert 'og:image" content="https://www.bchgroup.ie/images/hero-van.jpg' in home
    assert "railway.app" not in home
    assert "<loc>https://www.bchgroup.ie/</loc>" in (tmp_path / "sitemap.xml").read_text()
    assert "Sitemap: https://www.bchgroup.ie/sitemap.xml" in (tmp_path / "robots.txt").read_text()


def test_stored_settings_cannot_pin_old_site_url(tmp_path):
    build.build_site(merge(default_content(), {"settings": {
        "site_url": "https://web-production-95242.up.railway.app"}}), tmp_path)
    assert "railway.app" not in (tmp_path / "sitemap.xml").read_text()


def _app(store, tmp_path, host):
    from server.app import create_app
    return create_app(store, tmp_path / "s", admin_password="correct-horse-battery",
                      secret_key="k", testing=True, canonical_host=host)


def test_old_host_redirects_to_canonical(store, tmp_path):
    c = _app(store, tmp_path, "www.bchgroup.ie").test_client()
    r = c.get("/fleet.html?x=1", base_url="https://web-production-95242.up.railway.app")
    assert r.status_code == 301
    assert r.headers["Location"] == "https://www.bchgroup.ie/fleet.html?x=1"
    # health checks and the canonical host itself are served normally
    assert c.get("/health", base_url="https://web-production-95242.up.railway.app").status_code == 200
    assert c.get("/", base_url="https://www.bchgroup.ie").status_code == 200


def test_no_redirect_without_canonical_host(store, tmp_path):
    c = _app(store, tmp_path, None).test_client()
    assert c.get("/", base_url="https://web-production-95242.up.railway.app").status_code == 200
def test_structured_data_logo_is_real_png(tmp_path):
    build.build_site(merge(default_content(), {}), tmp_path)
    assert "\"logo\": \"https://www.bchgroup.ie/images/logo-500.png\"" in (tmp_path / "index.html").read_text()
