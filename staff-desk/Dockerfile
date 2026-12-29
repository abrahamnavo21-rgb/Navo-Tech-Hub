FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends fonts-dejavu-core && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY staffdesk staffdesk
COPY web web
ENV STAFF_DATA=/data PYTHONUNBUFFERED=1
RUN useradd --system desk && mkdir -p /data && chown desk /data && chmod 700 /data
USER desk
VOLUME /data
EXPOSE 8000
CMD ["uvicorn", "staffdesk.server:app", "--host", "0.0.0.0", "--port", "8000"]
