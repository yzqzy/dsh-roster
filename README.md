---
description: "One roster.json, many saved plans plus one default session preset: role tables with default models for DSH delegate tools, a build-time generator, and a left-sidebar console that applies them with a confirmed restart."
---

# dsh-roster

English | [中文](README.zh.md)

## Summary

A *plan* (stored as a roster in `roster.json`) is a table of roles for [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) (DSH) delegation: which `delegate_*` tools a lead has, what each role does, whether it writes files, and which provider / model / reasoning effort it presets by default (the three are optional as a group). `dsh-roster` turns only the default plan (`default`) into one session preset; the other plans stay in the same `roster.json` as switchable alternatives, and the **Role orchestration** page in the left sidebar edits them. The session preset id is fixed — the optional top-level `presetId` of `roster.json` (default `roster`) — so applying another plan only swaps the preset content, never the id: after a restart, existing sessions automatically pick up the new template.

Presets cannot be generated at runtime: the DSH loader copies `insert` entries literally and never evaluates `!!js` inside them. So `dsh-roster` generates the patch **before boot** — `roster.json` → `gen` → `cordis.patch.yml` → restart — and the console's **Apply** button asks for confirmation first, then validates, saves, preflights and restarts.

This tool targets authors who ship their own bundle or app directory: the generator writes the patch into your bundle; it does not create a bundle for you.

## Table of Contents

- [How it works](#how-it-works)
- [Quick start](#quick-start)
- [Roster file](#roster-file)
- [Template](#template)
- [HTTP API](#http-api)
- [First run](#first-run)
- [Console](#console)
- [CLI](#cli)
- [Compatibility and limitations](#compatibility-and-limitations)

## How it works

1. `roster.json` is the single source of truth for plans, roles and their default models.
2. `dsh-roster gen` composes the bundle's `cordis.patch.yml` from the app-dir main-section template (host configuration + `@@PRESETS@@`) and the package skeletons (generic lead persona, a slim tool list, one `delegate_<role>` slot per role with `modelSelection: true`, plus default `agentOptions` when the role presets a model). `--check` regenerates in memory and fails when the file on disk has drifted.
3. After a restart the one preset for the default plan is registered; alternative plans generate no preset and only stay saved in the console. **Save only writes the template (`roster.json` + patch) without changing the active plan; Apply asks for confirmation first, then sets the selected plan as `default`, saves, preflights and restarts to switch/activate it.** While running, the lead can still override provider / model / effort per call; the plan value is only the default.
4. **Role orchestration** edits `roster.json`, runs `gen`, and applies the result with a confirmed restart.

## Quick start

Requirements: DSH `^0.3.0-rc.4` (see `engines.dsh` in package.json; older versions refuse to load it); Node 24 (ships with DSH). No build step, no third-party dependencies. Works on macOS, Linux and Windows.

You do not need an npm release to try it: clone this repository and install that checkout into a DSH profile. The CLI commands below run the checkout's `gen.mjs` directly.

1. Clone, then install the bundle into your profile:

   ```bash
   git clone https://github.com/yzqzy/dsh-roster.git
   dsh plugin --profile <profile> add /path/to/dsh-roster
   # or, once published to npm:
   dsh plugin --profile <profile> add @yzqzy/dsh-roster
   ```

   A workspace that already depends on the package can add it as a `link:` dependency like any other bundle.

2. Point the plugin at your files. Put the plugin Config in your profile patch, or in your app template's main section so `gen` writes it into the generated patch; a by-id override replaces the whole `config`, so restate every field:

   ```yaml
   - id: roster
     name: '@yzqzy/dsh-roster'
     config:
       rosterPath: /abs/path/roster.json
       templatePath: /abs/path/cordis.template.yml
       patchPath: /abs/path/cordis.patch.yml
       restartCommand: npm run restart   # optional
       appliedMarkerPath: /abs/path/dsh-roster-applied.json   # optional, defaults to the OS temp dir
   ```

   The command runs through your shell and must restart the **entire DSH host** serving this profile — not just this plugin — using whatever command works on your system.

   Relative paths resolve against the profile directory; absolute paths are kept as-is. The plugin has zero dependencies and declares no Config schema — `resolveConfig` validates by hand (non-strings fall back to defaults). Without `restartCommand`, **Apply** saves and generates, then stops at a failed preflight and does not restart.

3. Run `node /path/to/dsh-roster/gen.mjs init` in your app directory — a DSH bundle root: an existing bundle you ship, or a directory of your own. For a new directory, add a `package.json` with `"name"`, `"private": true` and `"dsh": { "bundle": { "patch": "./cordis.patch.yml" } }`; `dsh plugin add` needs it to load the generated patch. `init` writes `roster.json` (built-in sample + `childPreset: ""`), the main-section template `cordis.template.yml` (see [Template](#template)), and the optional dedicated child preset `child.yml`. The template ships with no providers: add your own provider rows to the main section (the base DeepSeek providers work if their key is configured). Writing them by hand also works — the preset / slot skeletons ship inside the package; you never write them.

4. Generate the patch:

   ```bash
   node /path/to/dsh-roster/gen.mjs gen --roster roster.json --template cordis.template.yml --out cordis.patch.yml
   ```

5. Install the app directory as a bundle and restart DSH (skip the install if it is already a loaded bundle):

   ```bash
   dsh plugin --profile <profile> add /path/to/your-app
   ```

6. Open **Role orchestration** in the left sidebar. Select a plan and press **Apply**: confirm once, then it validates and writes `roster.json` (with `default` set to the selected plan), regenerates the patch, preflights, and restarts.

## Roster file

```json
{
  "default": "roster",
  "childPreset": "roster-child",
  "rosters": [
    {
      "id": "roster",
      "name": "Division of labor",
      "order": 1,
      "roles": [
        { "name": "planner", "description": "plan, options, acceptance criteria", "writes": false,
          "provider": "glm", "model": "glm-5.4", "reasoningEffort": "high" },
        { "name": "coder", "description": "implementation, fixes, refactors", "writes": true,
          "provider": "glm", "model": "glm-5.3-flash", "reasoningEffort": "high" }
      ]
    }
  ]
}
```

| Field | Rule |
| --- | --- |
| `default` | The `id` of the default plan. Must exist. Only this plan is rendered as a session preset (the session preset id itself is the fixed `presetId`, not this plan id); the other plans stay saved in `roster.json`; Apply in the console sets it to the currently selected plan. |
| `childPreset` | Optional. Shown as **Sub-agent mode**. The `agentPreset` of every `delegate_*` slot: the id of your dedicated child preset (`[a-z][a-z0-9-]*`). Empty / absent = **Same as the main agent**: the line is not rendered and children inherit the parent preset. |
| `presetId` | Optional, default `roster`. The fixed id of the generated session preset (`[a-z][a-z0-9-]*`); it must differ from a non-empty `childPreset` and may not be a DSH built-in preset id (`standard` / `chat` / `ptc` / `minimal` / `cordis`). Applying a different plan changes the preset content, never this id. |
| `rosters[].id` | `[a-z][a-z0-9-]*`. The plan's identity inside `roster.json` only — it is not the session preset id; the patch entry is `preset-<presetId>`. Editable in the console at any time; it takes effect after Apply, and renaming the default plan or the id referenced by Sub-agent mode updates the matching top-level reference. |
| `rosters[].name` | Plan name shown in the preset menu. Bare scalar: subject to the YAML safety rules below. |
| `rosters[].order` | Preset menu order of the default plan; lower comes first (alternative plans generate no preset). |
| `rosters[].leadRules` | Optional. One paragraph per item — rendered as the persona's numbered `Rules:` block right after the generic discipline sentence. Each item is a single line: no newlines, no `@@`. Empty / absent = the whole block is omitted. |
| `rosters[].planMode` | Optional boolean (default `false`). `true` keeps the `planning` group (`plan-mode`) in the preset; `false` / absent removes the whole group. |
| `roles[].name` | `[a-z][a-z0-9_]*`, unique inside a plan. Becomes `delegate_<name>` and the entry `tool-subagent-<name>`. |
| `roles[].description` | Goes into the persona's role line: `<name> = <description>`. No newlines, no `@@`. |
| `roles[].writes` | When `true`, the persona marks the role as writing files. |
| `roles[].provider` / `model` / `reasoningEffort` | Optional as a group: the slot's default `agentOptions`, limited to `[A-Za-z0-9._:/-]`. `provider` and `model` must be both filled or both empty; `reasoningEffort` may stay empty while they are filled, but cannot be set alone. All three empty / absent = no preset model and no `agentOptions` line: the lead chooses provider / model / effort per call via `modelSelection: true`; a call with none uses the Host subagent default model, else inherits the parent's model. |

`validate` checks all of the above, plus YAML safety rules: `rosters[].name` may not be `null`, `true`, `false`, `yes`, `no`, `on`, `off` or `~` (case-insensitive), nor a plain integer / decimal — YAML would coerce the type. On any violation `gen` exits `1` and names the JSON path (e.g. `rosters[0].roles[2].name`).

Empty model fields mean the role presets no model: `modelSelection: true` stays on every slot, so the lead picks a provider / model per call; a call that passes none falls back to the Host's subagent default model, and with no default configured the child inherits the parent session's model (`dsh-tool-subagent/README.md` semantics: tool-configured defaults > Host `defaultModel` > parent inheritance).

Everything else in the main section — providers, the shared child preset, third-party rows — is static text and is copied verbatim; the lead persona and tool list live in the package skeletons, see [Template](#template).

## Template

The template has two layers, each owning half of the result:

- **Package skeletons** (`templates/preset.yml` + `templates/slot.yml`): the fixed part of every preset — generic lead persona, slim tool list, compaction / delegation groups, one `delegate_<role>` slot per role. They ship with the package and are read by `gen` from fixed paths (resolved against the package itself, independent of cwd); they are not configurable.
- **App-dir main section** (`cordis.template.yml`): your host configuration — providers, an optional dedicated child preset, third-party rows — plus one `@@PRESETS@@`. `dsh-roster init` copies the package's `templates/main.yml` over as a starting point; `emit-template` adds that same copy to an app directory that already has a plan file but no template.

`gen` composes the patch from main section + skeletons: the main section gets `@@DEFAULT@@` (the fixed session preset id) and `@@PLAN_ID@@` (the active plan id), and only the default plan (`roster.default`) renders one preset block spliced into `@@PRESETS@@`. Placeholders are plain-text substitutions; `{{model}}` inside persona text is left untouched.

Main-section placeholders:

| Placeholder | Replaced with |
| --- | --- |
| `@@DEFAULT@@` | The generated session preset id (top-level `presetId`, default `roster`) — fixed, never a plan id |
| `@@PLAN_ID@@` | The active plan's id (`roster.default`); the main section fills it directly, and the preset skeleton also consumes it to generate the `# dsh-roster:plan=` marker line |
| `@@PRESETS@@` | The single preset block rendered from the default plan (`roster.default`) |

Skeleton placeholders (fixed inside the package, listed for reference):

| Skeleton | Placeholder | Replaced with |
| --- | --- | --- |
| preset | `@@ID@@` / `@@NAME@@` / `@@ORDER@@` | The session preset id (`presetId`) / the active plan's name / order |
| preset | `@@PLAN_ID@@` | The active plan's id, used to generate the `# dsh-roster:plan=` marker line |
| preset | `@@DESCRIPTION@@` | `<name>：精简工具集 + <N> 个按角色委派的 delegate_* + workflow；lead 拆任务、验收、合并` (`N` = role count) |
| preset | `@@ROLES_LINE@@` | `name = description` (` (writes files)` appended when `writes` is true), joined with `; ` |
| preset | `@@LEAD_RULES@@` | Own line: with non-empty `rosters[].leadRules` it becomes a blank line, `Rules:` and one numbered line per rule, indented like the persona block; empty / absent the line is removed and no blank line is left |
| preset | `@@PLAN_MODE_GROUP@@` | Own line: with `planMode: true` the packaged plan-mode group is spliced in verbatim; with `false` / absent the line is removed |
| preset | `@@SLOTS@@` | One slot per role, concatenated |
| slot | `@@ROLE@@` | Role name |
| slot | `@@CHILD_PRESET@@` | With a non-empty top-level roster `childPreset` the line becomes `agentPreset: <childPreset>`; empty / absent, the whole line is removed (children inherit the parent preset) |
| slot | `@@AGENT_OPTIONS@@` | Own line: with `provider` + `model` filled it becomes `agentOptions: { provider: <provider>, model: <model> }` — plus `, reasoningEffort: <effort>` when the effort is set; with all three empty / absent the line is removed (no preset model) |

Two preset placeholders are filled straight from plan fields: `@@LEAD_RULES@@` renders `rosters[].leadRules` as the persona's numbered `Rules:` block (omitted entirely when the array is empty or absent), and `@@PLAN_MODE_GROUP@@` splices the packaged plan-mode group in when `rosters[].planMode` is `true`. Both are per-plan, so two plans in one bundle can disagree.

Rules:

- A preset block always ends with exactly one newline: when `@@SLOTS@@` is the last line of the preset skeleton, the slots' own newline closes the block and no blank line appears between preset blocks; when it sits mid-skeleton, the rest of the skeleton follows the last slot verbatim.
- `!!js` lines, comments and indentation are copied byte-for-byte from both the main section and the skeletons; only `gen` writes the output.
- Skeletons are not "expanded": to change the packaged main-preset persona or tool list, change the package skeleton; per-plan role text comes from `roles[].description`. The optional dedicated child preset lives in the package's `templates/child.yml` (`init` copies it into the app directory; mount its block in the main section and set the top-level `childPreset` in roster.json).

## HTTP API

The host side (`index.js`) registers seven exact POST routes on the host webServer under a common `/dsh-roster/` prefix. Every route runs with `auth: 'required'` and only owner peers get through; the transport is plain HTTP routing, not Typert remote.

| Route | Request | Success (200) | Failure |
| --- | --- | --- | --- |
| `/dsh-roster/read` | — | `{ ok, configured, roster, dirty, applied, appliedDefault, childPreset, seed, presets }` | — |
| `/dsh-roster/save` | `application/json` body `{ "roster": … }`, up to 64 KiB | `{ ok: true, changed, warnings }` | `400` validation `{ ok:false, errors, warnings }`; `400` / `413` bad / oversized body; `415` content-type not JSON |
| `/dsh-roster/init` | `application/json` body `{ "dir": …, "force": … }` — both optional | `{ ok: true, written, skipped }` — writes `roster.json` (built-in sample + `childPreset: ""`), `cordis.template.yml` and `child.yml` into `dir` (default: the directory of `patchPath`); existing files are skipped unless `force` | `400 { ok:false, error }` when unconfigured and no `dir` |
| `/dsh-roster/preflight` | — | `{ ok, dirty, errors, sessions, subagents, hasRestartCommand }` | — |
| `/dsh-roster/apply` | — | `{ ok: true, restarting: true }` — writes the applied marker, then runs `restartCommand` detached from the server's process group | `409` preflight failed `{ ok:false, errors }` |
| `/dsh-roster/seed` | — | `{ ok: true, seed }` — the built-in sample plan | — |
| `/dsh-roster/consume-applied` | — | `{ ok: true, appliedAt }` — reads and deletes the marker | — |

Across all routes: non-owner → `403`; non-POST → `405`; a thrown handler error → `500 { ok:false, error }`. When unconfigured, `read` answers `configured: false` with `roster` / `dirty` / `applied` / `appliedDefault` = `null` and `childPreset` = `''`. `presets` lists the available child preset ids. `applied` is whole-patch: the current disk patch matches the one loaded at Host startup byte for byte; while it is not applied the plan-list header shows **Changes pending apply**. `appliedDefault` is the plan id from the `dsh-roster:plan=` marker in the startup snapshot's patch — the plan currently running (`null` if unreadable); old patches generated without the marker fall back to the `default` of `agent-preset-registry`. It is the source of the per-row **Applied** pill. `sessions` / `subagents` are always `null` for now (no countable service can be injected safely); the confirmation dialog no longer shows these counters.

## First run

The fresh-app-directory path: `dsh plugin add` installs the plugin → run `node /path/to/dsh-roster/gen.mjs init` in the app directory (or open **Role orchestration** and press **Initialize files** in the empty state — the button runs the same `init`) → edit `cordis.template.yml`: the template ships with no providers, so add yours to the main section (for a dedicated child preset, mount the `child.yml` block in the main section and set the top-level `childPreset` in roster.json) → generate (`node /path/to/dsh-roster/gen.mjs gen`; a bundle usually wires it as `npm run gen`) → install the app directory as a bundle (`dsh plugin --profile <profile> add <app dir>`; skip if it is already a loaded bundle) → restart DSH. Then open **Role orchestration** for day-to-day edits.

On a standalone install without a `roster.json` the console starts empty with **Create from sample**, **New plan** and **Initialize files**. **Create from sample** loads the built-in sample plan — five roles, structure only, every provider / model / effort left blank. The three fields are optional as a group, so the sample applies as-is: a role left blank presets no model, and the lead picks one per call. Two suggestions when you do fill them in: give the reviewer a model from a different family than the coder's — it sees problems the writer cannot see itself; and the lead can pass provider / model / effort per call to upgrade a role (say, the coder) temporarily. **Apply** writes `roster.json`, regenerates the patch and confirms a restart only once validation passes.

## Console

The page registers in the left sidebar as a standalone, session-independent view.

- **Left column:** the plan list lists every saved plan (switchable alternatives); clicking a row selects the plan to edit/apply (single highlighted row; initially the plan matching `default`). The green **Applied** pill marks the plan whose id matches the `dsh-roster:plan=` marker read from the Host startup snapshot's patch (`appliedDefault`; old patches without the marker fall back to the registry `default`; unique in the list; tooltip "Currently applied plan (default for new sessions)"), and **Unsaved** marks a plan whose draft differs from its saved version (checked per plan). The list header shows **Changes pending apply** only while disk and running config differ (tooltip: apply and restart to activate). Selection and applied plan may differ: the selected plan is the target of the next **Apply**, and after applying the applied marker moves to it. Alternative plans stay in `roster.json` and do not show up in the menu. Add, duplicate and remove plans. **Copy** deep-copies the roles, rules and plan mode into a new plan right below the source, with a "copy" name and a unique id that stays editable any time.
- **Right:** **Basics** (`id`, `name`, `order`, **Plan mode**, **Lead rules**), **Sub-agent mode** (default **Same as the main agent**), and the role table — `name`, `description`, `writes`, `provider`, `model`, `effort`. Provider / model / effort are optional dropdowns fed by the models configured in the running DSH; efforts follow the selected model.
- **Empty state:** **Create from sample**, **New plan**, **Initialize files**.
- **Save / Apply:** at the bottom of the right panel. **Save** validates the draft, writes `roster.json` and runs `gen` — it saves the template **without switching the active plan** (`default` stays unchanged; if you edited the active plan, the list header then shows **Changes pending apply** and you still need Apply + restart; if you edited an alternative plan, only the saved alternative template changes). **Apply** shows **one** confirmation dialog first (saved plan count, roles per plan and the interruption notice); only after confirming does it validate the draft, set `default` to the currently selected plan, write `roster.json`, run `gen`, preflight patch consistency and `restartCommand`, and run `restartCommand` detached from the server's process group; the page reloads after the server returns. Cancelling changes nothing; validation / preflight errors are shown on the page and no restart happens; Apply is disabled with an "already matches" hint when nothing changed and the selected plan is already the default.

Restart is a user action. The plugin registers no agent tool, so an agent can never trigger it.

## CLI

```
# straight from a checkout (no npm release or bin link needed; the `gen` subcommand is optional)
node /path/to/dsh-roster/gen.mjs gen --roster roster.json --template cordis.template.yml --out cordis.patch.yml
node /path/to/dsh-roster/gen.mjs --help
# when your app directory depends on the package (link:), the bin link works too
npx dsh-roster gen --roster roster.json --template cordis.template.yml --out cordis.patch.yml
```

| Subcommand | Purpose |
| --- | --- |
| `gen` (default, may be omitted) | `roster.json` + main-section template → patch. |
| `init [--dir <dir>] [--force]` | The starting point of a fresh bundle: writes `roster.json` (built-in sample + `childPreset: ""`), `cordis.template.yml` (copy of `templates/main.yml`) and `child.yml` (copy of `templates/child.yml`) into `<dir>` (default `.`). Existing files are skipped; `--force` overwrites. |
| `emit-template [--out <file>] [--force]` | Copies `templates/main.yml` to `--out` (default `./cordis.template.yml`), equivalent to init's template step — for app directories that already have a roster but no template. Refuses to overwrite; `--force` allows it. |

| Flag (gen) | Meaning |
| --- | --- |
| `--roster` | Roster file to read. |
| `--template` | Main-section template (see [Template](#template)). |
| `--out` | Patch to write (atomic: temp file, then rename); with `--check`, the patch to compare against. |
| `--check` | Regenerate in memory and compare with `--out`: prints `一致` and exits `0` when equal; exits `1` with `run gen` when they differ. |
| `--force` | init / emit-template: overwrite existing files (without it, emit-template exits `1` on an existing target). |
| `--help` | Print usage. |

Invalid input (bad `id`, `name`, `childPreset` or `presetId`, a `presetId` equal to `childPreset` or to a DSH built-in preset id, duplicate plan id or role name, missing `default`, YAML safety rules) exits `1` and names the path.

| Package export | Points at |
| --- | --- |
| `@yzqzy/dsh-roster` (`.`) | `index.js` — host plugin entry (HTTP routes) |
| `@yzqzy/dsh-roster/gen` | `gen.mjs` — generator API + CLI |
| `@yzqzy/dsh-roster/package.json` | `package.json` |

## Compatibility and limitations

Verified against DSH `0.3.0-rc.4` source; the package declares `engines.dsh: ^0.3.0-rc.4` as its supported range:

- Nested `!!js` inside a preset's plugin config is evaluated when the child plugin activates, so templates may keep their existing expressions.
- `insert` must be a literal entry list; the generator emits plain YAML for that reason.
- `modelSelection: true` reads a per-call route first and the Host default route otherwise; the roster value is the default.
- HMR watches patch files, not files read by expressions, so editing `roster.json` never hot-applies — only `gen` plus a restart does.

Platform notes:

- The plugin and the generator are pure Node / browser code and run on macOS, Linux and Windows.
- Generated presets enable `tool-bash` on POSIX and `tool-pwsh` on Windows.
- `restartCommand` runs through the platform shell — use whatever command your shell can execute.
- Writing the patch file retries around Windows file locks: the atomic temp-file + rename backs off and retries `EPERM` / `EACCES` / `EBUSY` on `win32`.

Known limits:

- Structural changes need a process restart. Main sessions resume through `session-auto-resume`; sub-agents and running shell jobs of other sessions are interrupted. The confirmation dialog states the counts.
- The shared child preset cannot be hidden from the preset menu (DSH has no `hidden` field); give it `order: 99`.
