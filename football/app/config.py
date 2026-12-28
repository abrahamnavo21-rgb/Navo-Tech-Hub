import os
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = Path(os.environ.get("FOOTBALL_DATA", ROOT / "data"))
MODEL_PATH = Path(os.environ.get("FOOTBALL_MODEL", DATA / "models" / "rfdetr_medium.onnx"))
MODEL_URL = "https://huggingface.co/onnx-community/rfdetr_medium-ONNX/resolve/main/onnx/model.onnx"
MODEL_SHA256 = "768928acf337ac86d069c9d55a929e11e563c1e1d272a3ffc9366248d66b2654"
THREADS = int(os.environ.get("FOOTBALL_THREADS", "0"))  # 0 = all cores

ANALYSIS_FPS = float(os.environ.get("FOOTBALL_FPS", "5"))
MAX_UPLOAD_MB = int(os.environ.get("FOOTBALL_MAX_UPLOAD_MB", "8000"))
MAX_MINUTES = int(os.environ.get("FOOTBALL_MAX_MINUTES", "130"))
ALLOW_SIGNUP = os.environ.get("FOOTBALL_ALLOW_SIGNUP", "1") == "1"
SECURE_COOKIES = os.environ.get("FOOTBALL_SECURE_COOKIES", "0") == "1"
