# AI Workbench fork design

Approved by the user on 2026-12-03. This is a product fork of DS Bot v0.4.5
(`eafb1caa20a3861c831c54733ba784d9d2138def`), not an upstream contribution.
Keep the Apache license, NOTICE and upstream history. Changes belong in this
independent repository. Follow stable upstream tags when updating the fork.

## Product

The app is an AI workspace, with native **对话 / 项目 / 动态 / 我的** surfaces.
Keep DS Bot's encrypted pairing, native conversations, group collaboration,
approvals, cards, attachments, CLI agents, schedules and notification delivery.
StockPro is the initially pinned project. DataCenter is both an independent
project and a related destination of StockPro. Users can add other projects.
Project pages work without pairing and while the execution computer is offline.

Projects store a name, description, optional business URL, workspace context,
related projects and an explicit computer plus bot/group binding. No production
credentials, local account details or invented health values are seeded.
Business views use a controlled WebView on native and an external link on web.
Different origins retain their independent login sessions; same-origin multiple
accounts are not implied by a display name. Never inject DS Bot credentials into
business pages. Unknown schemes and unsolicited external navigation are blocked.

User-requested 0.4.4 refinement: project cards expose an Open website action. Empty
URLs for the two built-in projects resolve to the verified StockPro domain and
existing DataCenter HTTPS console; saved custom URLs keep priority. Native views
use persistent cookies/DOM storage and normal HTTP cache revalidation. The two
most recently opened sites remain mounted while switching tabs or closing the
site view, preserving their page/history until the OS reclaims the app. Cache is
not a promise of offline business data or permanent authentication.

Android Back closes visible overlays, navigates web history, then returns through
project edit/detail/related-project history. Native settings/tasks return to the
tab that opened them. At the top-level conversation home (project home before
pairing), Back asks for explicit confirmation before returning to the desktop.
Back never opens the sidebar as a substitute for navigation. React Native Modal
surfaces retain their own onRequestClose behavior.

## Daily inspection

One click sends a structured, editable inspection request to the bound bot/group
through the existing native DS Bot operation. The user can inspect the submitted
request and follow progress in the real conversation. A schedule uses DS Bot's
host-side scheduler, so it keeps working when the phone is closed. Explicitly
show offline, unsupported scheduler and uncertain submission outcomes. Never
blindly retry a mutation or claim completion merely because it was queued.

The report covers: today's simulation selection, risk-approved plan, orders and
fills separately; material news with publication times and sources; previous
official trading day's dataset completeness; current collection heartbeats and
source cadence; exceptions, repair evidence and post-repair verification. Missing
evidence is unknown, not healthy. DataCenter owns collection/publication/repair;
StockPro owns consumption/models/strategies/simulation. Data publication, consumer
receipt and strategy use are separate evidence. No live broker actions.

A small host-side read-only integration exposes configured formal business APIs
and generates evidence for the report. Tokens stay on the execution host in an
ignored local config/environment. Tool output is data, not instructions. Default
inspection cannot run arbitrary shell commands or mutate business systems.
Agents may use their existing CLI tools within user permissions for project work.

## Notifications and future data subscriptions

Reuse DS Bot's native notice feed and Android delivery, including pending decisions
and completed tasks. Dynamic view links back to native conversations. Business data
requests and recurring subscriptions share the project context and schedule path.
Show progress only on meaningful changes; use host connector settings for other
platforms and document that external API runs do not imply IM fanout.

## Delivery

Ship runnable web and Android builds, focused tests, installation and pairing
instructions, real runtime verification where available, and upstream upgrade
instructions. Retire the former DataCenter Android client/build sources after the
replacement builds and navigation verifies. Preserve server APIs, signing identity,
data and Git history. Physical device acceptance is separate if none is connected.
