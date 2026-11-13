# Box for the Needpedia rebuild: everything the autobots and the gate need, with
# every package packed in advance so checks run with no internet.
# Build (from the project folder):
#   docker build --build-arg UID=$(id -u) --build-arg GID=$(id -g) -t autobot-check-np .
# Rebuild it whenever package.json or pnpm-lock.yaml changes.
FROM node:22-bookworm-slim
ARG UID=1000
ARG GID=1000

RUN apt-get update \
 && apt-get install -y --no-install-recommends postgresql git python3 ca-certificates \
 && rm -rf /var/lib/apt/lists/*

RUN npm install -g pnpm@10.28.0

# The worker runs as the same user number as the computer's owner; give that number a name,
# because the database tools refuse to run for a nameless user.
RUN (getent group "$GID" || groupadd -g "$GID" np) && (getent passwd "$UID" || useradd -m -u "$UID" -g "$GID" np)

ENV npm_config_store_dir=/pnpm-store
# Copy packages instead of linking them, so the worker owns its files.
ENV npm_config_package_import_method=copy
COPY package.json pnpm-lock.yaml /seed/
RUN cd /seed && pnpm fetch && rm -rf /seed && chmod -R a+rwX /pnpm-store

COPY tools/readweb.ts /usr/local/lib/readweb.ts
RUN printf '#!/bin/sh\nexec node /usr/local/lib/readweb.ts "$@"\n' > /usr/local/bin/readweb \
 && chmod 755 /usr/local/bin/readweb

RUN git config --system user.name "autobot" \
 && git config --system user.email "autobot@localhost" \
 && git config --system init.defaultBranch main \
 && git config --system --add safe.directory '*'

WORKDIR /work
