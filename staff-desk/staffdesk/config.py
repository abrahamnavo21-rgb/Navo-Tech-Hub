"""Settings, all from environment variables. The README explains each one."""
import os

env = os.environ.get

DATA = os.path.abspath(env("STAFF_DATA", os.path.join(os.path.dirname(__file__), "..", "data")))
FILES = os.path.join(DATA, "files")
MAX_FILE = 10 * 1024 * 1024
# The first account can always be made. After that, new accounts need this set to 1.
ALLOW_SIGNUP = env("STAFF_ALLOW_SIGNUP", "0") == "1"
# Set to 1 when the app is served over https.
SECURE_COOKIE = env("STAFF_HTTPS", "0") == "1"

SMTP_HOST = env("STAFF_SMTP_HOST", "")
SMTP_PORT = int(env("STAFF_SMTP_PORT", "587"))
SMTP_USER = env("STAFF_SMTP_USER", "")
SMTP_PASSWORD = env("STAFF_SMTP_PASSWORD", "")
SMTP_FROM = env("STAFF_SMTP_FROM", "") or SMTP_USER
# "starttls" (usual on port 587), "ssl" (usual on port 465) or "none" (only for a mail server on this machine)
SMTP_SECURITY = env("STAFF_SMTP_SECURITY", "ssl" if SMTP_PORT == 465 else "starttls")

AI_MODEL = env("STAFF_AI_MODEL", "claude-opus-5-6")
AI = env("STAFF_AI", "1" if env("ANTHROPIC_API_KEY") or env("ANTHROPIC_AUTH_TOKEN") else "0") == "1"


def email_ready():
    return bool(SMTP_HOST and SMTP_FROM)
