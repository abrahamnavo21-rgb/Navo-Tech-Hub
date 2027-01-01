import os
import sys
import tempfile

os.environ["STAFF_DATA"] = tempfile.mkdtemp(prefix="staff-test-")
os.environ["STAFF_ALLOW_SIGNUP"] = "1"
for name in ("STAFF_SMTP_HOST", "STAFF_AI", "ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN"):
    os.environ.pop(name, None)
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import pytest
from fastapi.testclient import TestClient

from staffdesk import config, mailer, reminders, server

HEAD = {"x-staff-app": "1"}


@pytest.fixture(scope="session", autouse=True)
def app():
    reminders.Clock.run = lambda self: None         # tests decide when the daily run happens
    with TestClient(server.app, headers=HEAD) as c:
        yield c


@pytest.fixture
def make(app):
    count = iter(range(100))

    def client(name="Kollie Stores"):
        server._tries.clear()
        c = TestClient(server.app, headers=HEAD)
        r = c.post("/api/signup", json={"name": name, "email": f"{os.urandom(4).hex()}{next(count)}@example.com", "password": "long enough", "timezone": "Africa/Monrovia"})
        assert r.status_code == 200, r.text
        c.email = r.json()["email"]
        return c
    return client


@pytest.fixture
def boss(make):
    return make()


@pytest.fixture
def outbox(monkeypatch):
    """Email is set up, and every message lands in this list."""
    sent = []
    monkeypatch.setattr(config, "SMTP_HOST", "mail.test")
    monkeypatch.setattr(config, "SMTP_FROM", "desk@example.com")
    monkeypatch.setattr(mailer, "send", lambda to, subject, body, name, reply="": sent.append({"to": to, "subject": subject, "body": body}))
    return sent
