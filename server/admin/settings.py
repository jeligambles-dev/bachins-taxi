"""/admin/contact: phone, email, WhatsApp, plus the email-confirmation flag."""
import re

from flask import redirect, render_template, request

from content import ValidationError

from . import bp
from .auth import flash_err, flash_ok, login_required
from .forms import publish, publisher, too_long

_EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
_PHONE = re.compile(r"^\+?[0-9 ]{7,20}$")
_WHATSAPP = re.compile(r"^[0-9]{7,15}$")
_FACEBOOK = re.compile(r"^https://(www\.|m\.)?facebook\.com/[^\s\"<>]+$")
# Review links Google hands out: g.page/r/…/review, maps.app.goo.gl/…,
# search.google.com/local/writereview?…, or a google.<tld> Maps/Search page.
_GOOGLE_REVIEW = re.compile(
    r"^https://(g\.page|maps\.app\.goo\.gl|goo\.gl|search\.google\.com|(www\.)?google\.[a-z]{2,3}(\.[a-z]{2})?)/[^\s\"<>]*$")
FIELDS = ("phone", "phone_display", "email", "whatsapp_number", "facebook_url", "google_review_url")


def _mutator(form):
    vals = {k: form.get(k, "").strip() for k in FIELDS}
    has_fb = "facebook_url" in form   # older forms without the field keep it
    has_gr = "google_review_url" in form

    def mutate(view):
        # fields this tab didn't change keep their fresh value (another tab
        # or device may have changed them since the form was rendered)
        for k in FIELDS:
            orig = form.get("o__" + k)
            if orig is not None and orig.strip() == vals[k]:
                vals[k] = (view["settings"].get(k) or "").strip()
        if not has_fb:
            vals["facebook_url"] = (view["settings"].get("facebook_url") or "").strip()
        if not has_gr:
            vals["google_review_url"] = (view["settings"].get("google_review_url") or "").strip()
        errors = [e for k in FIELDS if (e := too_long(vals[k], k.replace("_", " ").capitalize()))]
        if not _PHONE.match(vals["phone"]):
            errors.append("Phone number must be 7 to 20 digits or spaces, optionally "
                          "starting with + (e.g. +353 87 033 0046)")
        if not vals["phone_display"]:
            errors.append("Phone number as shown on the site can't be empty")
        if not _EMAIL.match(vals["email"]):
            errors.append("Email address doesn't look right (e.g. name@example.com)")
        if not _WHATSAPP.match(vals["whatsapp_number"]):
            errors.append("WhatsApp number must be digits only, 7 to 15 of them "
                          "(country code, no + or spaces, e.g. 353870330046)")
        if vals["facebook_url"] and not _FACEBOOK.match(vals["facebook_url"]):
            errors.append("Facebook page must be a facebook.com link starting with https:// "
                          "(e.g. https://www.facebook.com/yourpage), or empty to hide it")
        if vals["google_review_url"] and not _GOOGLE_REVIEW.match(vals["google_review_url"]):
            errors.append("Google review link must be the link Google gives you, starting with https:// "
                          "(e.g. https://g.page/r/…/review), or empty to hide the button")
        if errors:
            raise ValidationError(errors)
        return {"settings": {**view["settings"], **vals}}
    return mutate


@bp.route("/contact", methods=["GET", "POST"])
@login_required
def contact():
    errors = []
    if request.method == "POST":
        errors = publish(_mutator(request.form))
        if not errors:
            flash_ok("Saved. The site is updated.")
            return redirect("/admin/contact")
    c = publisher().content()
    src = request.form if request.method == "POST" else c["settings"]
    vals = {k: src.get(k, "") for k in FIELDS}
    orig = {k: (request.form.get("o__" + k, c["settings"].get(k, ""))
                if request.method == "POST" else c["settings"].get(k, ""))
            for k in FIELDS}
    return render_template("admin/settings.html", vals=vals, orig=orig, errors=errors)

