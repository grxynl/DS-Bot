# 106 AI Runtime Implementation Plan

> **For agentic workers:** Execute this plan inline using superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Run the AI team, scheduling and private relay on 192.168.0.106, with model calls using the server's existing Magpie.

**Architecture:** Keep the signed download service and add isolated, persistent DS Bot/DSH and relay services in `/home/grx/deploy/ai-workbench`. Expose the encrypted relay and authenticated console below `https://api.grxynl.com/aiapp/`; model and origin listeners bind loopback. The Windows team stays independently paired.

**Tech Stack:** DS Bot v0.4.5, DSH 0.2.2-rc.5, Node24, Docker Compose, Nginx, Cloudflare Tunnel, Magpie OpenAI Responses.

**Spec:** `docs/plans/2026-12-03-ai-workbench.md` plus user correction: server on106, model via Magpie.

## Global Constraints

- No DSH patching, no production StockPro/DataCenter changes, no production database mounts.
- Runtime state and secrets remain outside Git and public downloads; no extra backups.
- Magpie already listens on server loopback3425; do not expose or copy its credentials.
- Native chat and scheduler use the configured Magpie route; local Codex uses a dedicated config.
- Public relay URL is `wss://api.grxynl.com/aiapp/v1/link`; download routes stay unchanged.
- Docker has no socket mount and mounts only the dedicated team/workspace/integration directories.
- Validate real Magpie response and encrypted relay RPC, not just process health.

## Task1: Isolated server runtime

**Files:** `scripts/workbench/server/Dockerfile`, `compose.yaml`, `magpie.patch.yml`, `codex.config.toml`.

**Interfaces:** DSH loopback18881, relay loopback18887, Magpie loopback3425; persistent data at the dedicated deployment root.

- [x] Verify server Magpie `/v1/models` and a bounded Responses request using existing `group/group`.
- [x] Build the upstream Docker recipe at the pinned source and add the pinned Codex CLI and relay code.
- [x] Configure provider `magpie`, protocol `openai-responses`, baseURL `http://127.0.0.1:3425/v1`, default model `group/group`.
- [x] Start only these new services with persistent data and restart policies; verify non-root UID and loopback binds.

## Task2: Private encrypted communication

**Files:** `scripts/workbench/server/nginx.conf`; reuse upstream `link/` without protocol changes. A separate gateway preserves the existing download container.

**Interfaces:** Exact public `/aiapp/v1/link` reverse-proxies WebSocket to `/v1/link` on18887.

- [x] Add bounded WebSocket proxy; syntax-check before reloading Nginx.
- [x] Connect disposable identities through public WSS and verify encrypted RPC roundtrip and unpaired refusal; close connections and revoke test pairing. Relay stores only hashed device registrations.
- [x] Configure the106 team to use the new relay and show the user its supported pairing page.
- [x] Reproduce phone Origin403, preserve public Host in the proxy, verify accepted same-origin and rejected foreign-origin handshakes. User Xiaomi phone paired successfully.
- [x] Publish prefixed browser client and verify real pairing, chat display and reload reconnect; revoke only the temporary browser device.
- [x] Verify download manifest/APK paths and unrelated routes remain correct.

## Task3: Acceptance and source sync

**Files:** `docs/workbench/README.md`, `DISTRIBUTION_20261203.md`, `SERVER_20261203.md`.

- [x] Run one bounded team conversation via Magpie and record exact model/endpoint and response result.
- [x] Verify scheduler capability, durable state after service restart and no duplicate host instance.
- [x] Explain current official relay vs self-hosted relay, model-provider independence, and Windows/server team distinction.
- [x] Commit and push the product branch to `origin`; keep official `upstream`. Runtime changes pushed as `d5360cbf6` and remote SHA verified.
