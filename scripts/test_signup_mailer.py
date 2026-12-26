"""Tests for signup_mailer.py. Nothing leaves this computer: python scripts/test_signup_mailer.py"""
import hashlib
import re
import smtplib
import unittest
from unittest import mock

import signup_mailer as sm

MEMBER = {"team_id": "t1", "slot": 1, "attempts": 1, "full_name": "Ana <b>", "email": "ana@x.org", "team": "Bulls & Co", "competition": "Test Cup", "has_account": False, "has_login": False}


class FakeStore:
    def __init__(self, members, saved=True):
        self.members, self.saved, self.calls = list(members), saved, []

    def rpc(self, name, **args):
        self.calls.append((name, args))
        if name == "claim_links":
            return [self.members.pop(0)] if self.members else []
        return self.saved if name == "save_link" else None

    def args(self, name):
        return [a for n, a in self.calls if n == name]


class MailerTest(unittest.TestCase):
    def run_one(self, member=MEMBER, saved=True, status=200, body="{}", smtp_error=None):
        self.store = FakeStore([member], saved)
        m = sm.Mailer(self.store, "http://api", "key", "https://site/", "Brightside <hi@x.org>", "help@x.org", host="mail.example", user="u", password="p")
        self.posted = m.http.post = mock.Mock(return_value=mock.Mock(status_code=status, ok=status < 400, text=body))
        with mock.patch.object(sm.smtplib, "SMTP") as smtp:
            self.server = smtp.return_value.__enter__.return_value
            self.server.send_message.side_effect = smtp_error
            wait = m.step()
        done = self.store.args("finish_link")[0]
        return done["p_result"], done["p_error"], wait

    def test_new_member(self):
        self.assertEqual(self.run_one(), ("sent", None, 40))
        self.assertEqual(self.posted.call_args.kwargs["json"], {"email": "ana@x.org", "user_metadata": {"full_name": "Ana <b>"}})
        self.assertTrue(self.server.starttls.called)
        msg = self.server.send_message.call_args.args[0]
        text, html = (p.get_content() for p in msg.iter_parts())
        token = re.search(r"https://site/set-password#([\w-]{43})\s", text).group(1)
        self.assertEqual(self.store.args("save_link")[0]["p_hash"], hashlib.sha256(token.encode()).hexdigest())
        self.assertIn(token, html)
        self.assertIn("Ana &lt;b&gt;", html)
        self.assertNotIn("<b>", html)
        self.assertEqual((msg["To"], msg["Reply-To"], msg["Subject"]), ("ana@x.org", "help@x.org", "Set your Brightside Finance password"))

    def test_existing_member_keeps_their_account(self):
        self.assertEqual(self.run_one({**MEMBER, "has_account": True, "has_login": True})[0], "sent")
        self.assertFalse(self.posted.called)
        self.assertIn("You already have a Brightside Finance account", self.server.send_message.call_args.args[0].as_string())

    def test_account_made_in_an_earlier_try(self):
        self.assertEqual(self.run_one(status=422, body='{"error_code":"email_exists"}')[0], "sent")

    def test_login_service_problems(self):
        self.assertEqual(self.run_one(status=503), ("wait", "Login service: HTTP 503", sm.PAUSE))
        self.assertEqual(self.run_one(status=400, body="bad")[0], "retry")
        self.assertFalse(self.server.send_message.called)

    def test_email_problems(self):
        refused = lambda code: smtplib.SMTPRecipientsRefused({"ana@x.org": (code, b"no")})
        self.assertEqual(self.run_one(smtp_error=refused(550)), ("failed", "550 no", 40))
        self.assertEqual(self.run_one(smtp_error=refused(451))[0], "wait")
        self.assertEqual(self.run_one(smtp_error=smtplib.SMTPDataError(452, b"too many"))[0], "wait")
        self.assertEqual(self.run_one(smtp_error=smtplib.SMTPServerDisconnected())[0], "wait")
        self.assertEqual(self.run_one(smtp_error=OSError())[0], "wait")

    def test_deleted_team(self):
        self.assertEqual(self.run_one(saved=False)[0], "failed")
        self.assertFalse(self.server.send_message.called)

    def test_nothing_waiting(self):
        self.assertIsNone(sm.Mailer(FakeStore([]), "http://api", "k", "https://s", "a@b").step())


if __name__ == "__main__":
    unittest.main()
