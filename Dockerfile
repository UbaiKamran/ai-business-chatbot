FROM python:3.13-slim
WORKDIR /srv
ENV PYTHONUNBUFFERED=1 HOME=/home/bot
RUN useradd --create-home bot && mkdir storage && chown bot storage

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Download the embedding model now, so the first start is quick.
USER bot
RUN python -c "from chromadb.utils.embedding_functions import ONNXMiniLM_L6_V2; ONNXMiniLM_L6_V2()(['ready'])"

COPY app app
COPY widget widget
COPY demo demo
COPY clients clients

EXPOSE 8100
# Load every client's documents, then start. Keep one worker: rate limits live in memory.
CMD ["sh", "-c", "for c in clients/*/; do python -m app.ingest $(basename $c); done; exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8100}"]
