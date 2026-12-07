FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    TZ=Asia/Jakarta

WORKDIR /app

RUN groupadd --system --gid 10001 aiuser \
    && useradd --system --uid 10001 --gid aiuser --no-create-home --shell /sbin/nologin aiuser

COPY pyproject.toml README.md ./
RUN pip install --upgrade pip \
    && pip install .

COPY --chown=aiuser:aiuser app ./app
COPY --chown=aiuser:aiuser knowledge ./knowledge
COPY --chown=aiuser:aiuser eval ./eval

USER aiuser

EXPOSE 8001

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8001"]
