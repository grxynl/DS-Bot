# Device, reports and management delivery

The app manages multiple paired computers through their existing encrypted links. Every Bot and action shows a stable device label (editable local alias plus a short host id). Switching computers changes the execution scope; it does not migrate Bots or merge teams.

Activity retains actionable notices and replies beginning with a configurable report marker, default `【报告】`. Conversation history stays complete. Foreground banners and Android delivery use the same rule, with an explicit option for all replies. Reports retain host identity across switches and restarts; opening an old report switches to its paired host first. Inspection/subscription templates reserve the marker for the final report.

Projects gain a separate absolute workspace path and a hierarchical picker over the host's existing folders API. Saving metadata preserves another host's binding unless the user explicitly rebinds it. 106 exposes selected development source directories read-write and published source directories read-only, excluding secrets, runtime data and Git metadata. A workspace index states the actual paths and access limits. The user can select the actual DSH read-only, workspace-write or container administrator preset for the bound Bot/group; other projects sharing that executor share its permissions. Bot details expose the existing name editor directly.

Prompt generation, saving a local draft, sending once, creating a schedule and editing an existing schedule are separate actions. Editing uses the original task id and optimistic revision checks through DSH's public schedule service; conflicts require a reload. Existing paused state and target remain intact. No delete-and-recreate fallback. Running deliveries already admitted retain their prompt; future deliveries use the saved edit.

Conversation management lists active and hidden conversations, offers reversible archive/restore through `set-flags`, and explains that this hides a conversation without stopping its tasks. DSH Classic archives remain on the computer: the encrypted remote channel intentionally does not expose the independent engine API. Bot historical parts stay accessible through chat history; deleted Bots have no fabricated recycle bin.

Updates use the existing HTTPS distribution origin. A pasted full manifest URL is normalized to its base; a reset action restores the default, and network/HTTP failures are distinguished from invalid manifests. The gateway streams APK responses without temporary-file buffering because its 16 MB temporary filesystem cannot hold an APK.

Implementation order: (1) pure notice/device/draft rules and tests, (2) management UI and project picker, (3) versioned schedule edit API and tests, (4) focused mobile/host verification and isolated mock smoke, (5) signed 0.4.3 APK, web export and 106 rollout with readback. Preserve existing pairing, Magpie models, production databases and Android signing identity.
