"""Settings, all from environment variables."""
import os
import re

DATA = os.path.abspath(os.environ.get("MATCH_DATA", os.path.join(os.path.dirname(__file__), "..", "data")))
MODELS = os.environ.get("MATCH_MODELS", os.path.join(DATA, "models"))
MAX_BYTES = int(float(os.environ.get("MATCH_MAX_GB", "8")) * 1e9)
MAX_MATCHES = int(os.environ.get("MATCH_MAX_PER_COACH", "50"))
# Set to 0 once your coaches have accounts.
ALLOW_SIGNUP = os.environ.get("MATCH_ALLOW_SIGNUP", "1") == "1"
# Set to 1 when the app is served over https.
SECURE_COOKIE = os.environ.get("MATCH_HTTPS", "0") == "1"


def folder(match_id):
    if not re.fullmatch(r"[0-9a-f]{32}", match_id):
        raise ValueError("bad match id")
    return os.path.join(DATA, "matches", match_id)
