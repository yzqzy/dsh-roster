---
description: "One roster.json, many session presets: role tables with default models for DSH delegate tools, a build-time generator, and a left-sidebar console that applies them with a confirmed restart."
---

# dsh-roster

English | [中文](README.zh.md)

> **Status: in development.** This README describes the target behavior of the first release. The generator and the console plugin are being built; until then, install from a local checkout.

## Summary

A *roster* is a table of roles for [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) (DSH) delegation: which `delegate_*` tools a lead has, what each role does, whether it writes files, and which provider / model / reasoning effort it uses by default. `dsh-roster` turns one `roster.json` into as many session presets as you have rosters, and gives you a page in the left sidebar to edit the table.

Presets cannot be generated at runtime: the DSH loader copies `insert` entries literally and never evaluates `!!js` inside them. So `dsh-roster` generates the patch **before boot** — `roster.json` → `gen` → `cordis.patch.yml` → restart — and the console's **Apply** button runs that last step after a preflight check and a single confirmation.

## Table of Contents

- [How it works](#how-it-works)
- [Quick start](#quick-start)
- [Roster file](#roster-file)
- [Console](#console)
- [CLI](#cli)
- [Compatibility and limitations](#compatibility-and-limitations)

## How it works

1. `roster.json` is the single source of truth for roles and their default models.
2. `dsh-roster gen` fills a template patch with one main preset per roster — persona, one `delegate_<role>` slot per role with `modelSelection: true` and default `agentOptions` — and writes the bundle's `cordis.patch.yml`. `--check` regenerates in memory and fails when the file on disk has drifted.
3. After a restart every preset is registered. **Switching rosters is just starting a session in another preset — no restart.** Only structural edits (adding or removing rosters or roles, changing a persona) need `gen` plus a restart. Day-to-day model changes do not: every slot has `modelSelection: true`, so the lead can pass provider / model per call and the roster value is only the default.
4. The console page edits `roster.json`, runs `gen`, and applies the result with a confirmed restart.

## Quick start

Requirements: DSH `0.3.0-rc.4` or a later `0.3.0-rc.*`; Node 24 (ships with DSH). No build step, no third-party dependencies.

1. Install the bundle into your profile (from a local checkout until the first release):

   ```bash
   dsh plugin --profile <profile> add /path/to/dsh-roster
   ```

   A workspace that already depends on the package can add it as a `link:` dependency like any other bundle.

2. Point the plugin at your files. The plugin Config lives in the bundle's own `cordis.patch.yml` or in your profile patch; a by-id override replaces the whole `config`, so restate every field:

   ```yaml
   - id: roster
     name: '@yzqzy/dsh-roster'
     config:
       rosterPath: /abs/path/roster.json
       templatePath: /abs/path/cordis.template.yml
       patchPath: /abs/path/cordis.patch.yml
       restartCommand: bash bin/dsh-workbench stop && bash bin/dsh-workbench start   # optional
   ```

   Relative paths resolve against the profile directory. Without `restartCommand` the console still saves and generates, but **Apply** is disabled.

3. Write `roster.json` (see below) and a template: your current patch with two placeholders, `{{DEFAULT}}` and `{{PRESETS}}`.

4. Generate, then restart DSH:

   ```bash
   npx dsh-roster gen --roster roster.json --template cordis.template.yml --out cordis.patch.yml
   ```

5. Open **roster** in the left sidebar. **Save** writes `roster.json` and regenerates the patch; **Apply** preflights, asks for confirmation once, and restarts.

## Roster file

```json
{
  "default": "workbench",
  "rosters": [
    {
      "id": "workbench",
      "name": "Workbench",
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
| `default` | The `id` of the roster new sessions get. Must exist. |
| `rosters[].id` | `[a-z][a-z0-9-]*`. Becomes the preset `id`; the patch entry is `preset-<id>`. |
| `rosters[].name` | Shown in the preset menu. |
| `rosters[].order` | Menu order; lower comes first. |
| `roles[].name` | `[a-z][a-z0-9_]*`, unique inside a roster. Becomes `delegate_<name>` and the entry `tool-subagent-<name>`. |
| `roles[].description` | Goes into the persona's role line: `<name> = <description>`. |
| `roles[].writes` | When `true`, the persona marks the role as writing files. |
| `roles[].provider` / `model` / `reasoningEffort` | The slot's default `agentOptions`. |

Everything else in a preset — the lead's rules, the shared child preset, providers, third-party rows — is static text in your template and is copied verbatim.

## Console

The page registers in the left sidebar as a standalone, session-independent view.

- **Left column:** roster list with the current roster highlighted; add and remove rosters.
- **Right:** roster metadata (`id` read-only, `name`, `order`) and the role table — `name`, `description`, `writes`, `provider`, `model`, `effort`. Provider / model / effort are dropdowns fed by the models configured in the running DSH; efforts follow the selected model.
- **Save:** validates, writes `roster.json`, runs `gen`. A validation error is shown in place; nothing is written.
- **Apply:** enabled only when the generated patch is in sync. It runs a preflight — `gen --check`, `dsh --dump-config`, and the number of running sessions and sub-agents — and shows **one** confirmation dialog with what changed and what will be interrupted. Confirming runs `restartCommand` detached from the server's process group; the page then waits for the server to come back and reloads.

Restart is a user action. The plugin registers no agent tool, so an agent can never trigger it.

## CLI

```
dsh-roster gen --roster <roster.json> --template <template.yml> --out <patch.yml> [--check]
```

| Flag | Meaning |
| --- | --- |
| `--roster` | Roster file to read. |
| `--template` | Template patch with `{{DEFAULT}}` and `{{PRESETS}}`. |
| `--out` | Patch to write (atomic: temp file, then rename). |
| `--check` | Regenerate in memory and compare with `--out`; exit `1` with `run gen` when they differ. |

Invalid input (bad `id` or `name`, duplicate role, missing `default`) exits `1` and names the path.

## Compatibility and limitations

Verified against DSH `0.3.0-rc.4` source:

- Nested `!!js` inside a preset's plugin config is evaluated when the child plugin activates, so templates may keep their existing expressions.
- `insert` must be a literal entry list; the generator emits plain YAML for that reason.
- `modelSelection: true` reads a per-call route first and the Host default route otherwise; the roster value is the default.
- HMR watches patch files, not files read by expressions, so editing `roster.json` never hot-applies — only `gen` plus a restart does.

Known limits:

- Structural changes need a process restart. Main sessions resume through `session-auto-resume`; sub-agents and running shell jobs of other sessions are interrupted. The confirmation dialog states the counts.
- The shared child preset cannot be hidden from the preset menu (DSH has no `hidden` field); give it `order: 99`.
