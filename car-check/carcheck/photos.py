"""Makes every photo upright, small enough, and free of hidden data such as the place where it was taken."""
import io
import math

from PIL import Image, ImageOps

# Claude reads pictures of this size without shrinking them, so the places it points at are exact.
# Requests with many pictures also have a limit of 2000 pixels a side.
MAX_EDGE, MAX_TOKENS, MAX_BYTES = 1988, 4784, 900_000
Image.MAX_IMAGE_PIXELS = 120_000_000


class PhotoError(Exception):
    pass


def fit(width, height):
    def ok(w, h):
        w, h = math.ceil(w / 28), math.ceil(h / 28)
        return max(w, h) * 28 <= MAX_EDGE and w * h <= MAX_TOKENS
    scale = min(1, MAX_EDGE / max(width, height))
    size = width, height
    while not ok(*size):
        size = max(1, round(width * scale)), max(1, round(height * scale))
        scale *= 0.99
    return size


def prepare(data):
    """Returns (jpeg, width, height)."""
    try:
        with Image.open(io.BytesIO(data), formats=("JPEG", "PNG", "WEBP")) as raw:
            if raw.width * raw.height > Image.MAX_IMAGE_PIXELS:
                raise PhotoError("This picture is too large.")
            raw.draft("RGB", (MAX_EDGE, MAX_EDGE))
            im = ImageOps.exif_transpose(raw).convert("RGB")
    except (OSError, ValueError, SyntaxError, Image.DecompressionBombError):
        raise PhotoError("This file could not be read as a picture. Use a JPG, PNG or WebP photo.") from None
    if min(im.size) < 200:
        raise PhotoError("This picture is too small to inspect.")
    im = im.resize(fit(*im.size), Image.LANCZOS)
    for quality in (88, 78, 65, 50, 35):
        out = io.BytesIO()
        im.save(out, "JPEG", quality=quality, optimize=True)
        if out.tell() <= MAX_BYTES:
            break
    return out.getvalue(), *im.size
