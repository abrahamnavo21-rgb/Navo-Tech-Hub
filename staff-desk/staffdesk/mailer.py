"""Sends one email through the mail server in the settings."""
import smtplib
import ssl
from email.message import EmailMessage
from email.utils import formataddr, formatdate, make_msgid

from . import config


class MailError(Exception):
    pass


def send(to, subject, body, sender_name, reply_to=""):
    msg = EmailMessage()
    msg["From"] = formataddr((sender_name, config.SMTP_FROM))
    msg["To"] = to
    if reply_to:
        msg["Reply-To"] = reply_to
    msg["Subject"] = subject
    msg["Date"] = formatdate()
    msg["Message-ID"] = make_msgid(domain=config.SMTP_FROM.rpartition("@")[2] or None)
    msg.set_content(body)
    try:
        if config.SMTP_SECURITY == "ssl":
            server = smtplib.SMTP_SSL(config.SMTP_HOST, config.SMTP_PORT, timeout=30, context=ssl.create_default_context())
        else:
            server = smtplib.SMTP(config.SMTP_HOST, config.SMTP_PORT, timeout=30)
        with server:
            if config.SMTP_SECURITY == "starttls":
                server.starttls(context=ssl.create_default_context())
            if config.SMTP_USER:
                server.login(config.SMTP_USER, config.SMTP_PASSWORD)
            server.send_message(msg)
    except smtplib.SMTPAuthenticationError:
        raise MailError("The mail server refused the user name or password.") from None
    except smtplib.SMTPRecipientsRefused:
        raise MailError("The mail server refused this address.") from None
    except (smtplib.SMTPException, OSError) as e:
        raise MailError(f"The mail server could not be used ({type(e).__name__}).") from None
