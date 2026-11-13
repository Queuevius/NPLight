# Check box for the Needpedia rebuild: everything the autobots and the gate need,
# packed in advance so the box runs with no internet.
# Build (from the project folder): docker build -t autobot-check-np .
# Rebuild it whenever package.json or pnpm-lock.yaml changes.
FROM node:22-bookworm-slim

RUN apt-get update \
 && apt-get install -y --no-install-recommends postgresql git python3 ca-certificates \
 && rm -rf /var/lib/apt/lists/*

RUN npm install -g pnpm@10.28.0

ENV npm_config_store_dir=/pnpm-store
COPY package.json pnpm-lock.yaml /seed/
RUN cd /seed && pnpm fetch && rm -rf /seed

RUN git config --system user.name "autobot" \
 && git config --system user.email "autobot@localhost" \
 && git config --system init.defaultBranch main \
 && git config --system --add safe.directory '*'

WORKDIR /work
