#!/usr/bin/env python3
"""Creates an account for each new team member and emails them a link to set their password.

Sends slowly on purpose: when a new domain suddenly sends a lot, its emails land in spam. EMAILS_PER_HOUR sets the speed.
Needs supabase/migrations/20261225_02_signups.sql. Settings (environment variables):
  API_URL, API_SECRET_KEY      required; as for price_updater.py
  SITE_URL                     required; https://www.brightsidefinance.org
  SMTP_HOST, MAIL_FROM         required; MAIL_FROM is an address or "Brightside Finance <name@domain>"
  SMTP_PORT                    optional; default 587
  SMTP_USER, SMTP_PASS         optional; needed by any real email service
  MAIL_REPLY_TO                optional
  EMAILS_PER_HOUR              optional; default 90, which leaves room for password and confirmation emails

  python signup_mailer.py          run forever
  python signup_mailer.py --once   send what is waiting, then exit
"""
import hashlib
import logging
import os
import secrets
import smtplib
import ssl
import sys
import time
from email.message import EmailMessage
from html import escape

import requests

from api_store import Store

POLL = 15           # seconds between checks when nothing is waiting
PAUSE = 300         # seconds to wait when the email service is down or says we are sending too much
LOCAL = ("127.0.0.1", "localhost")

log = logging.getLogger("signup_mailer")


class Unavailable(Exception):
    """Nothing can be sent right now. The email itself is fine."""


def compose(member, link, sender, reply_to=None):
    name, team, competition = member["full_name"], member["team"], member["competition"]
    lines = [f"Hi {name},", f'You are on the team "{team}" in the {competition}.']
    if member["has_login"]:
        subject = f'You are on the team "{team}"'
        button = "Set a new password"
        lines += ["You already have a Brightside Finance account with this email. Sign in the way you usually do, and your team will be there.",
                  "If you forgot your password, or did not make that account yourself, set a new password with this link:"]
    else:
        subject = "Set your Brightside Finance password"
        button = "Set your password"
        lines += ["We made you a Brightside Finance account. To start trading, set your password with this link:"]
    after = ["The link works once and expires in 7 days. Do not share it.",
             "If you did not expect this email, you can ignore it. Someone may have typed your email by mistake."]

    msg = EmailMessage()
    msg["Subject"], msg["From"], msg["To"] = subject, sender, member["email"]
    if reply_to:
        msg["Reply-To"] = reply_to
    msg.set_content("\n\n".join([*lines, link, *after, "Brightside Finance"]) + "\n")
    p = '<p style="margin:0 0 16px">{}</p>'.format
    msg.add_alternative(
        '<div style="font:16px/1.5 Arial,sans-serif;color:#1f2937;max-width:520px;margin:0 auto;padding:24px">'
        + "".join(p(escape(x)) for x in lines)
        + p(f'<a href="{escape(link)}" style="display:inline-block;background:#1f4d2b;color:#ffffff;font-weight:bold;padding:12px 28px;border-radius:999px;text-decoration:none">{button}</a>')
        + p(f'If the button does not work, copy this address into your browser:<br><span style="word-break:break-all">{escape(link)}</span>')
        + "".join(p(escape(x)) for x in after) + p("Brightside Finance") + "</div>", subtype="html")
    return msg


class Mailer:
    def __init__(self, store, api_url, key, site_url, sender, reply_to=None, host="", port=587, user=None, password=None, per_hour=90):
        self.store, self.site, self.sender, self.reply_to = store, site_url.rstrip("/"), sender, reply_to
        self.users_url = api_url.rstrip("/") + "/auth/v1/admin/users"
        self.http = requests.Session()
        self.http.headers.update({"apikey": key, "Authorization": f"Bearer {key}"})
        self.smtp = (host, port, user, password)
        self.gap = 3600 / per_hour

    def create_account(self, member):
        """Without a password, and with the email unconfirmed, so nobody can sign in until the link is used."""
        try:
            r = self.http.post(self.users_url, json={"email": member["email"], "user_metadata": {"full_name": member["full_name"]}}, timeout=30)
        except requests.RequestException as e:
            raise Unavailable(f"Login service: {type(e).__name__}")
        if r.status_code in (429, 500, 502, 503, 504) or r.status_code in (401, 403):
            raise Unavailable(f"Login service: HTTP {r.status_code}")
        if not r.ok and "email_exists" not in r.text:
            raise RuntimeError(f"Could not create the account: HTTP {r.status_code} {r.text[:150]}")

    def deliver(self, msg):
        host, port, user, password = self.smtp
        try:
            with smtplib.SMTP(host, port, timeout=30) as s:
                if host not in LOCAL:
                    s.starttls(context=ssl.create_default_context())
                if user:
                    s.login(user, password)
                s.send_message(msg)
        except smtplib.SMTPRecipientsRefused as e:
            code, text = next(iter(e.recipients.values()))
            self.refused(code, text)
        except smtplib.SMTPAuthenticationError as e:
            raise Unavailable(f"Email sign-in failed: {e.smtp_code}")
        except smtplib.SMTPResponseException as e:  # includes SMTPSenderRefused and SMTPDataError
            self.refused(e.smtp_code, e.smtp_error)
        except (OSError, smtplib.SMTPException) as e:
            raise Unavailable(f"Email service: {type(e).__name__}")

    @staticmethod
    def refused(code, text):
        text = text.decode(errors="replace") if isinstance(text, bytes) else str(text)
        if code < 500:  # "try again later", which is also how a sending limit is reported
            raise Unavailable(f"Email service: {code} {text[:150]}")
        raise ValueError(f"{code} {text[:200]}")

    def send(self, member):
        """Returns finish_link's result and error."""
        try:
            if not member["has_account"]:
                self.create_account(member)
            token = secrets.token_urlsafe(32)
            # A lost claim means an admin deleted the team, so there is nobody to email.
            if not self.store.rpc("save_link", p_team_id=member["team_id"], p_slot=member["slot"], p_hash=hashlib.sha256(token.encode()).hexdigest()):
                return "failed", "The team was deleted."
            # After the #, so the token never reaches a server log.
            self.deliver(compose(member, f"{self.site}/set-password#{token}", self.sender, self.reply_to))
            return "sent", None
        except Unavailable as e:
            return "wait", str(e)
        except ValueError as e:
            return "failed", str(e)
        except Exception as e:
            log.exception("Email failed")
            return "retry", f"{type(e).__name__}: {e}"

    def step(self):
        """Send one email. Returns how many seconds to wait, or None if nothing was waiting."""
        members = self.store.rpc("claim_links", p_limit=1)
        if not members:
            return None
        m = members[0]
        result, error = self.send(m)
        self.store.rpc("finish_link", p_team_id=m["team_id"], p_slot=m["slot"], p_result=result, p_error=error)
        log.log(logging.INFO if result == "sent" else logging.ERROR, "Team %s, person %s: %s %s", m["team_id"], m["slot"], result, error or "")
        return PAUSE if result == "wait" else self.gap


def main():
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    env = os.environ
    try:
        url, key = env["API_URL"], env["API_SECRET_KEY"]
        mailer = Mailer(Store(url, key), url, key, env["SITE_URL"], env["MAIL_FROM"], env.get("MAIL_REPLY_TO"), env["SMTP_HOST"],
                        int(env.get("SMTP_PORT") or 587), env.get("SMTP_USER"), env.get("SMTP_PASS"), float(env.get("EMAILS_PER_HOUR") or 90))
    except KeyError as e:
        sys.exit(f"{e.args[0]} is not set")
    once = "--once" in sys.argv
    while True:
        try:
            wait = mailer.step()
        except Exception as e:
            if once:
                raise
            log.error("Could not reach the database: %s", e)
            wait = PAUSE
        if once and wait in (None, PAUSE):
            break
        time.sleep(POLL if wait is None else wait)


if __name__ == "__main__":
    main()
