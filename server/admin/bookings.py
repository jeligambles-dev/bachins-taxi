"""/admin/bookings: every request sent through the website's booking forms."""
from zoneinfo import ZoneInfo

from flask import current_app, redirect, render_template

from . import bp, flash_ok, login_required

DUBLIN = ZoneInfo("Europe/Dublin")
STATUS = {"sent": None, "pending": "Email not sent yet",
          "failed": "Email not sent (it failed). Call or email the customer from here.",
          "not_configured": "Email not sent (email isn't set up). Call or email the customer from here."}


@bp.get("/bookings")
@login_required
def bookings():
    rows = current_app.extensions["store"].list_enquiries()
    items = [{**r, "when": r["created_at"].astimezone(DUBLIN).strftime("%a %d %b %Y, %H:%M"),
              "warning": STATUS.get(r["email_status"], "Email not sent")} for r in rows]
    return render_template("admin/bookings.html", items=items)


@bp.post("/bookings/<int:eid>/delete")
@login_required
def booking_delete(eid):
    current_app.extensions["store"].delete_enquiry(eid)
    flash_ok("Deleted.")
    return redirect("/admin/bookings")
