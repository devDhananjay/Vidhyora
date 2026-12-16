FROM python:3.12-slim AS xls-build
WORKDIR /source
RUN apt-get update && apt-get install -y --no-install-recommends default-jdk-headless \
    && rm -rf /var/lib/apt/lists/*
COPY tools/xls/ tools/xls/
RUN python tools/xls/prepare.py

FROM python:3.12-slim
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 SELLER_AI_DB=/data/vidyora-ai.sqlite3
WORKDIR /app
COPY requirements.txt .
RUN apt-get update && apt-get install -y --no-install-recommends default-jre-headless poppler-utils tesseract-ocr \
    && rm -rf /var/lib/apt/lists/* \
    && python -m pip install --no-cache-dir -r requirements.txt \
    && groupadd --system vidyora \
    && useradd --system --gid vidyora vidyora \
    && install -d -m 700 -o vidyora -g vidyora /data
COPY seller_ai/ seller_ai/
COPY --from=xls-build /source/.build/xls/ /app/.build/xls/
COPY --chmod=755 tools/ocr-linux.py /app/tools/ocr-linux.py
ENV SELLER_AI_PDF_OCR=/app/tools/ocr-linux.py
USER vidyora
EXPOSE 5071
CMD ["gunicorn", "--bind", "0.0.0.0:5071", "--threads", "4", "--timeout", "90", "--no-control-socket", "seller_ai.app:create_app()"]
