"""Checks uploads and makes sure every video plays in a browser."""
import json
import shutil
import subprocess

from .config import MAX_MINUTES
from .vision.pipeline import VideoError, probe

# Only plain video containers. Playlist formats could make ffmpeg open other
# files or addresses, so they are refused before anything decodes the upload.
SAFE = ["-protocol_whitelist", "file", "-format_whitelist", "mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,avi,mpegts"]


def inspect(path):
    p = subprocess.run(["ffprobe", "-v", "error", *SAFE, "-select_streams", "v:0", "-show_entries",
                        "stream=codec_name,pix_fmt,r_frame_rate,avg_frame_rate,width,height:stream_side_data=rotation:format=format_name,duration",
                        "-of", "json", str(path)], capture_output=True, text=True, timeout=120)
    data = json.loads(p.stdout or "{}") if p.returncode == 0 else {}
    if not data.get("streams"):
        raise VideoError("This file is not a video we can read. Use MP4, MOV, MKV, WEBM, AVI or TS.")
    return data["streams"][0], data["format"]


def _rate(s):
    a, b = (s or "0/1").split("/")
    return float(a) / float(b or 1) if float(b or 1) else 0.0


def prepare(folder, src, on_progress=lambda f: None):
    """Turn the upload into video.mp4 with steady timing. -> info dict"""
    st, fmt = inspect(src)
    dur = float(fmt.get("duration") or 0)
    if dur > MAX_MINUTES * 60:
        raise VideoError(f"The video is longer than {MAX_MINUTES} minutes. Split it into halves.")
    out = folder / "video.mp4"
    r, avg = _rate(st.get("r_frame_rate")), _rate(st.get("avg_frame_rate"))
    turned = any(d.get("rotation") for d in st.get("side_data_list", []))
    fine = (st["codec_name"] == "h264" and st.get("pix_fmt") == "yuv420p" and "mp4" in fmt["format_name"]
            and abs(r - avg) < 0.02 * max(r, 1) and r <= 61 and int(st["width"]) <= 1920 and not turned)
    if fine:
        cmd = ["-c", "copy"]                      # already browser friendly
    else:
        fps = min(30, round(avg) or 25)
        cmd = ["-vf", f"scale='min(1920,iw)':-2,fps={fps}", "-c:v", "libx264", "-preset", "veryfast", "-crf", "21",
               "-pix_fmt", "yuv420p"]
    tmp = folder / "tmp.mp4"
    p = subprocess.Popen(["ffmpeg", "-v", "error", "-nostdin", "-y", *SAFE, "-i", str(src), "-map", "0:v:0", *cmd, "-an",
                          "-movflags", "+faststart", "-progress", "pipe:1", str(tmp)],
                         stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True)
    for line in p.stdout:
        if line.startswith("out_time_us=") and dur and line.split("=")[1].strip().isdigit():
            on_progress(min(1.0, int(line.split("=")[1]) / 1e6 / dur))
    if p.wait() != 0:
        tmp.unlink(missing_ok=True)
        raise VideoError("This video is damaged or uses an unusual format. Try exporting it as MP4.")
    tmp.replace(out)
    if src != out:
        src.unlink(missing_ok=True)
    return probe(out)


def room_for(folder, size):
    return shutil.disk_usage(folder).free > size * 2.2 + 500e6
