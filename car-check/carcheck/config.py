"""Settings, all from environment variables. The README explains each one."""
import os

env = os.environ.get

DATA = os.path.abspath(env("CAR_DATA", os.path.join(os.path.dirname(__file__), "..", "data")))
FILES = os.path.join(DATA, "files")
MAX_FILE = 15 * 1024 * 1024
MAX_PHOTOS = 24         # per car. All photos go to the AI in one request, which has a size limit
# The first account can always be made. After that, new accounts need this set to 1.
ALLOW_SIGNUP = env("CAR_ALLOW_SIGNUP", "0") == "1"
# Set to 1 when the app is served over https.
SECURE_COOKIE = env("CAR_HTTPS", "0") == "1"

AI_MODEL = env("CAR_AI_MODEL", "claude-opus-5-6")
AI = env("CAR_AI", "1" if env("ANTHROPIC_API_KEY") or env("ANTHROPIC_AUTH_TOKEN") else "0") == "1"
