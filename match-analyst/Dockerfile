FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg fonts-dejavu-core && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY matchlab matchlab
COPY web web
ENV MATCH_DATA=/data MATCH_MODELS=/models PYTHONUNBUFFERED=1
# Put the detection model in the image, so the first match starts at once.
RUN python -c "from matchlab.detector import model_path; model_path('fast', '/models')" \
 && useradd --system coach && mkdir -p /data && chown -R coach /data /models
USER coach
VOLUME /data
EXPOSE 8000
CMD ["uvicorn", "matchlab.server:app", "--host", "0.0.0.0", "--port", "8000"]
