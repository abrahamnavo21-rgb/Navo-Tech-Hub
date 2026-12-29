FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends fonts-dejavu-core && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY staffdesk staffdesk
COPY web web
COPY start.sh .
ENV STAFF_DATA=/data PYTHONUNBUFFERED=1
RUN useradd --system desk && mkdir -p /data
VOLUME /data
EXPOSE 8000
# Starts as root only to prepare /data, then runs the app as "desk"
ENTRYPOINT ["sh", "/app/start.sh"]
