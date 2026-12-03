# Device, reports and management delivery

The app manages multiple paired computers through their existing encrypted links. Every Bot and action shows a stable device label (editable local alias plus a short host id). Switching computers changes the execution scope; it does not migrate Bots or merge teams.

Activity retains actionable notices and replies beginning with a configurable report marker, default `【报告】`. Conversation history stays complete. Foreground banners and Android delivery use the same rule, with an explicit option for all replies. Reports retain host identity across switches and restarts; opening an old report switches to its paired host first. Inspection/subscription templates reserve the marker for the final report.

Projects gain a separate absolute workspace path and a hierarchical picker over the host's existing folders API. Saving metadata preserves another host's binding unless the user explicitly rebinds it. 106 exposes only selected published source directories and documentation read-only, excluding secrets and runtime data. A workspace index states the actual paths and access limits.

Prompt generation, saving a local draft, sending once, creating a schedule and editing an existing schedule are separate actions. Editing uses the original task id and optimistic revision checks through DSH's public schedule service; conflicts require a reload. Existing paused state and target remain intact. No delete-and-recreate fallback. Running deliveries already admitted retain their prompt; future deliveries use the saved edit.

Conversation management lists active and hidden conversations, offers reversible archive/restore through `set-flags`, and explains that this hides a conversation without stopping its tasks. DSH Classic archives are listed separately through the documented engine API. Bot historical parts stay accessible through chat history; deleted Bots have no fabricated recycle bin.

Implementation order: (1) pure notice/device/draft rules and tests, (2) management UI and project picker, (3) versioned schedule edit API and tests, (4) focused mobile/host verification and isolated mock smoke, (5) signed 0.4.3 APK, web export and 106 rollout with readback. Preserve existing pairing, Magpie models, production databases and Android signing identity.
