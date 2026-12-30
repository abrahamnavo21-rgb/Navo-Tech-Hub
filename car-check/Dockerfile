FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends fonts-dejavu-core && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY carcheck carcheck
COPY web web
COPY start.sh .
ENV CAR_DATA=/data PYTHONUNBUFFERED=1
RUN useradd --system checker && mkdir -p /data
VOLUME /data
EXPOSE 8000
# Starts as root only to prepare /data, then runs the app as "checker"
ENTRYPOINT ["sh", "/app/start.sh"]
