Role orchestration: roster.json saves multiple alternative plans; gen renders only the default plan (`default`) as a session preset and its delegate_* delegation tools; the sidebar page edits them and a confirmed restart applies them.

## What it is

A management page in the left sidebar of the DSH web UI (slot `sidebar.panellist` entry + `main` panel). It edits plans (`roster.json`) through this plugin's Host routes — `/dsh-roster/read`, `/dsh-roster/save`, `/dsh-roster/preflight`, `/dsh-roster/apply`, `/dsh-roster/seed`, `/dsh-roster/consume-applied`, `/dsh-roster/init` (all POST + JSON, owner-only) — and applies a saved plan by restarting DSH after an explicit confirmation.

Screenshot: TODO

## Config fields

| Field | Meaning |
| --- | --- |
| `rosterPath` | Path to `roster.json` (relative paths resolve against the profile directory). |
| `templatePath` | Path to the patch template consumed by `gen`. |
| `patchPath` | Path of the generated `cordis.patch.yml`. |
| `restartCommand` | Restart command spawned detached by `/dsh-roster/apply` (required for applying). |
| `appliedMarkerPath` | Marker file the page polls after a restart (defaults to the OS temp dir). |

Until `rosterPath`, `templatePath` and `patchPath` are all set, the page shows only an explanatory panel listing these fields.

## Per-plan fields & initialize files

- **Sub-agent mode** — the optional top-level `childPreset` of `roster.json` is edited above the role table as a collapsed row (label 「子智能体模式」): the summary shows 「与主 agent 相同」 ("Same as the main agent", or the chosen preset id) plus a small 「高级」 / "Advanced" toggle that expands a select — first option 「与主 agent 相同」, then the preset ids reported by `/dsh-roster/read` (`presets`; when that list is missing or empty, a non-empty current value is still kept as a `*` fallback option). It is a shared top-level field, not a per-plan field: empty means sub-agents use the same session preset as the main agent; a non-empty value must match `/^[a-z][a-z0-9-]*$/` (precheck issue path `childPreset`) and is carried in every save payload.
- **Default plan** — the radio in front of each row in the left column selects the default plan (it also selects that row for editing; title 「设为默认」 / "Set as default"). Only the default plan (`default`) renders as a session mode; changing the radio only edits the draft, and after Save → Apply plus a restart the mode menu replaces the old default plan with the new one.
- **Plan mode & lead rules** — two more optional per-plan fields sit in the 「基本信息」 card: a 「计划模式」 switch (`role="switch"`, default off — hint 「开启后可用计划模式（exit_plan_mode）」) and a 「主 agent 规则」 textarea (one rule per line, placeholder 「每行一条；留空则只用包内默认的一句纪律」; typing stays in a local draft and commits on blur or Ctrl+Enter). Saving trims each rule and drops empty lines (`leadRules`, default `[]`, strings only; a rule containing `@@` fails the local precheck as `rosters[i].leadRules[j]`), and `planMode` is carried only as `true` / `false` (default `false`). Both ride in every save payload: `leadRules` renders into the preset persona as a numbered `Rules:` block, `planMode` adds the plan-mode tool group.
- **New plans & catalog columns** — 「新建方案」 creates a draft named 「新方案」 ("New plan") with id `plan-<n>` (unique, editable any time) and order = current max + 1. The role table is `name | description | writes | provider | model | effort | ×` with description as a single bordered input; provider / model / effort dropdowns show only the display name — the id moves into the option tooltip — and the effort column reads / writes the roster field `reasoningEffort`. An empty model cell shows the 「不预设」 placeholder: a role with provider / model left empty has no preset model and gets its model chosen per call; provider / model must be filled or left empty together (precheck issue), and `reasoningEffort` is optional (it cannot be set while provider / model stay empty). The bottom save / apply toolbar is pinned (sticky) so it never clips.
- **Duplicate plan** — the 「复制」 / "Copy" button at the end of a plan row deep-copies that plan's roles, lead rules and plan mode into a new plan, inserted right after the source and selected; the id derives from the source (`<id>-copy`, appending `-2` / `-3`… on collision with an existing plan or preset id, or `plan-copy` when the source id is empty), the name appends 「副本」 / "copy", and order = current max + 1. The copied plan is a saved alternative: it does not become the default or generate a session mode by itself; set its radio to default if needed, then save and apply. The row shows the 「未保存」 / "Unsaved" pill.
- **Id editable any time** — the id input in **Basics** is no longer locked after saving (format / duplicate prechecks only; like any other field it takes effect after save + apply). Renaming the plan currently referenced by `default` or `childPreset` updates that top-level reference to the new id; an empty `childPreset` (same as the main agent) is never rewritten.
- **Plan list & status pills** — the left 「方案列表」 lists every saved plan (switchable alternatives); clicking a row switches the right-hand editor, and the radio in front of a row selects the default plan (and selects that row). Rows only show **Unsaved** (that plan's draft differs from its saved version after normalization; checked per plan, not only for the selected row). The list header shows the whole-config status **Applied** (`applied === true`) or **Changes pending apply** (`applied === false`; tooltip: running config differs from disk; apply and restart to activate). **Only the default plan (`default`) is rendered as a session mode and appears in the DSH mode menu**; other plans stay saved in `roster.json` as alternatives and generate no preset. Switching the default plan only changes the draft; after Save the header shows pending, and after Apply + restart the session-mode menu replaces the old default plan with the new one. The reload after saving keeps the currently selected plan by id (falling back to its old index, then to the first plan); deleting a plan moves the selection according to the removed index.
- **Initialize files** — while no plan file exists yet, the empty state shows a third button 「初始化文件」 after 「从示例创建」 and 「新建方案」. It POSTs `/dsh-roster/init` with `{}`; the host writes the seed `roster.json` and the template main section into the app directory and answers `{ ok, written, skipped }`. On success the page toasts 「已写入：<files>」 and refreshes; on failure the error is shown inline.

## Apply flow

1. **Save** — the Host validates the roster (its `errors` / `warnings` are shown verbatim in red / amber), writes `roster.json` atomically and regenerates the patch.
2. **Apply** — enabled only when the generated patch is in sync (`dirty: false`); it runs `preflight` first and shows any errors.
3. **Confirm** — one dialog lists what will be written (saved plan count, roles per plan), shows session / subagent counts (「未知」while the counters are unavailable) and warns: the main session auto-resumes; other sessions' sub-level sessions and running shell tasks are interrupted. Only the default plan goes into the generated preset.
4. **Restart** — `apply` spawns `restartCommand` detached; the page shows 「重启中…」 and polls `consume-applied` every second; on `appliedAt` it reloads, and after 90 s it offers a retry.
5. **Reopen** — if the page loads after an apply, a toast shows the applied time read from the same marker.
