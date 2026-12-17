# 公式手順: https://github.com/microsoft/FreeHand/blob/main/docs/container.md
# Freehand にはサンドボックスが無いので、見せるのはこのリポジトリだけにする。
FROM python:3.12-slim

RUN apt-get update \
 && apt-get install -y --no-install-recommends git curl ca-certificates nodejs npm jq \
 && npm install -g tsx@4 \
 && rm -rf /var/lib/apt/lists/*

ARG FREEHAND_SPEC=git+https://github.com/microsoft/FreeHand@v0.1.5
RUN pip install --no-cache-dir "$FREEHAND_SPEC"

ENV FREEHAND_HOME=/freehand-home
RUN mkdir -p /freehand-home /work && chmod 777 /freehand-home /work \
 && git config --system --add safe.directory /work
WORKDIR /work
ENTRYPOINT ["freehand"]
