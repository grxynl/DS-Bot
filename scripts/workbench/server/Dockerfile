# Reuse the upstream DSH web deployment; add only the product's CLI and relay.
ARG NODE_IMAGE=node:24.14.0-bookworm-slim
FROM ${NODE_IMAGE} AS build
ARG DSH_VERSION=0.2.2-rc.5
RUN corepack enable && npm install -g "@deepseek-ai/dsh@${DSH_VERSION}" \
    --allow-scripts=@deepseek-ai/dsh-subprocess-local,node-pty,koffi,@google/genai,protobufjs
COPY ds-bot/ /src/ds-bot/
RUN cd /src/ds-bot && mkdir -p /opt/ds-bot && npm pack --pack-destination /opt/ds-bot \
    && mv /opt/ds-bot/ds-bot-*.tgz /opt/ds-bot/ds-bot.tgz \
    && DSH_HOME=/opt/dsh-template dsh plugin --profile web add /opt/ds-bot/ds-bot.tgz
COPY link/package.json link/package-lock.json /opt/workbench-link/
RUN cd /opt/workbench-link && npm ci --omit=dev --no-audit --no-fund
COPY link/src/ /opt/workbench-link/src/
COPY link/server/ /opt/workbench-link/server/

FROM ${NODE_IMAGE}
RUN apt-get update && apt-get install -y --no-install-recommends \
    bash git curl ca-certificates python3 python3-venv build-essential jq ripgrep unzip zip \
    ffmpeg less procps gosu && rm -rf /var/lib/apt/lists/* && corepack enable
COPY --from=build /usr/local/ /usr/local/
COPY --from=build /opt/dsh-template /opt/dsh-template
COPY --from=build /opt/ds-bot/ds-bot.tgz /opt/ds-bot/ds-bot.tgz
COPY --from=build /opt/workbench-link /opt/workbench-link
RUN npm install -g @openai/codex@0.173.0 --no-audit --no-fund \
    && ln -s /opt/ds-bot/ds-bot.tgz /tmp/ds-bot.tgz
COPY --chmod=0755 docker/entrypoint.sh /usr/local/bin/entrypoint.sh
COPY docker/docker.patch.yml /opt/ds-bot/docker.patch.yml
ENV DSH_HOME=/data DSH_PERMISSION_MODE=danger-full-access
WORKDIR /workspace
ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]
