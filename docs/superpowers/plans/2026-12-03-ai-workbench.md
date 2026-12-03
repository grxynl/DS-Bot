# AI Workbench implementation plan

Spec: `docs/plans/2026-12-03-ai-workbench.md`.

## Global Constraints

- Work only in E:/A0_pythonPro/ai-workbench for the new app. Preserve upstream license/history; this is a user-approved product fork pinned to v0.4.5, not a contribution into upstream dev.
- Preserve native DS Bot AI chat, encrypted pairing, group collaboration, approval/cards, CLI agents, schedules and notifications. Never replace them with a reduced REST chatbot or patch DSH.
- Project browsing works unpaired/offline. StockPro is initially pinned, DataCenter independent and linked. User-added projects are supported. No seeded secrets or invented production state.
- No business credentials in mobile storage, repository, screenshots or logs. Different business origins log in independently. Validate URLs and explicit host bindings.
- Inspection is read-only by default; no live trading. Use official trading calendars and formal StockPro/DataCenter contracts. Unknown evidence must remain unknown. No blind mutation retries.
- Focused tests per behavior and typecheck/export/build for delivery. Commit each completed task with existing human Git identity. No extra backups or duplicate code trees. No subagents from implementers.

### Task 1: Project domain and inspection requests

Files: mobile/src/workbench/{projects.ts,projects.test.ts,inspection.ts,inspection.test.ts,store.ts}; mobile/package.json test script if necessary.

Implement typed project definitions with id/name/description/business URL/workspace context/related project ids/pinned, and explicit binding {hostId,kind:bot|room,targetId}. Provide default StockPro and DataCenter records with empty URLs and no secrets. Validate URL schemes, forbid embedded credentials, permit HTTPS and explicit local/private HTTP development endpoints. Provide strict restore/validation that does not crash on corrupt storage; avoid silently resetting valid user projects. Use existing storage seam and subscribe/save interface. Domain module must be pure and testable without RN.

Implement Chinese daily inspection and custom data subscription prompt builders with project identity, context, separate trade-stage evidence, official trading calendar/source cadence, cited news, completeness vs publication vs consumption, exception/repair/recheck, timestamp/source/unknown/freshness, progress and final output template. Binding must match the connected host; dispatch via actual upstream operation names/payloads established by reading native chat/schedule code. Add pure payload builders and checks, not a mock dispatcher. Include tests of corrupted records, URL boundaries, host mismatch and inspection content/dispatch payloads. Schedule payload follows actual upstream daily support/timezone contract and reports unsupported group targets if upstream lacks them. Do not edit App/Shell UI in this task.

### Task 2: Native workbench surfaces and integration

Files: mobile/src/workbench/*.tsx; mobile/src/nav/ShellB.tsx; mobile/App.tsx; mobile/src/ui/i18n.ts when needed; mobile/src/workbench domain files only if interface fixes necessary.

Use Task 1 modules. Add native 对话/项目/动态/我的 navigation, keep existing ChatView and management routes. Unpaired boot enters shell with useful project screens and clear connect action; paired/offline still lets user browse projects. Provide project list/detail/editor, pinning, configurable URLs/workspace/bot or room binding with current host, related DataCenter entry, controlled business browser native and external open on web. Show required setup empty states, no fake KPIs. Clear form errors and touch targets >=44px. Match upstream palette, create a refined readable layout, accessible scrolling/mobile keyboard handling.

Detail provides editable inspection preview, send once via upstream call, schedule daily at chosen host-supported time, and custom data request. Navigate to the bound native chat after accepted send; offline/missing binding/host mismatch/errors/uncertain outcome are visible and don't auto-resend. Schedule creation must check actual capabilities/service state, display returned schedule, support pause/delete via existing Schedules route or own list so no orphan automation. Dynamic surface uses actual native notices/needs/tasks with empty state; preserve notification deep links and chat highlighting. My provides computers, notification/provider/model/bot and settings access. Tests for extracted navigation/state logic, mobile typecheck, existing affected tests and web export. No host or packaging edits in this task.

### Task 3: Formal business evidence tools and operational closure

Files: integrations/project-inspection/*; docs/workbench/*; scripts/workbench/*; root .gitignore additive entries. Do not change upstream ds-bot host internals unless no documented extension exists, then report first.

Implement a small Node host-side read-only CLI/MCP integration using actual current StockPro and DataCenter formal API routes inspected in the existing business checkouts. Config is ignored local file/environment with per-project allowed origin/API path and token environment references. No credential output; explicit timeout, redacted errors, response bounds and freshness/unknown. Expose inspection evidence and arbitrary permitted dataset reads through schema-constrained tool arguments, not arbitrary URLs/shell. MCP stdio supported for Codex/DSH connector registration. Provide runnable setup example and prompt/tool registration instructions. Test successful, partial, denied and timed-out evidence using local fixture HTTP servers; run a real read-only request if authorized existing endpoints are discoverable without secret exposure. Keep checks/repair queued/fixed distinct. Do not mutate production.

### Task 4: Package fork and retire old app

Files: mobile/app.config.js/app.json and fork update configuration, mobile/scripts/*, docs/workbench/*, README.md/README.zh.md minimal links; external old-app retirement in clean DataCenter feature branch controlled by root.

Use a distinct fork product name and package identity, or preserve old DataCenter package plus verified release key for install upgrade. Never use official DS Bot package/update release channel for fork binaries. Keep upstream protocol deep links working deliberately. Build typecheck/test/web and Android APK with available SDK/JDK; verify unpaired navigation and project setup in running UI. Document build install, runtime CLI pairing, notifications/background/platform limits and upstream merge steps. Disable old stock app update/deployment entry points that would distribute obsolete client. Root performs GitHub fork/push and scoped removal of console/android plus exclusively old build/publish tooling only after replacement verified, keeping business server routes/signing secrets/data/history. Record actual validations and blockers, no claims of device acceptance without a connected device.
