---
description: "一份 roster.json，多个会话模式：为 DSH 委派工具提供带默认模型的角色表、构建时生成器，以及一个确认后重启应用的左侧控制台。"
---

# dsh-roster

[English](README.md) | 中文

> **状态：开发中。** 本文描述首个版本的目标行为。生成器与控制台插件正在实现；首个版本发布前，请从本地检出安装。

## 概述

*roster（角色表）* 是 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)（DSH）委派用的角色表：lead 有哪些 `delegate_*` 工具、每个角色做什么、是否可写文件、默认用哪个 provider / model / reasoning effort。`dsh-roster` 把一份 `roster.json` 变成与 roster 数量相同的会话模式（preset），并在左侧菜单给你一个页面来编辑这张表。

preset 无法在运行时生成：DSH 的 loader 原样复制 `insert` 条目，不会求值其中的 `!!js`。所以 `dsh-roster` 在**启动前**生成 patch——`roster.json` → `gen` → `cordis.patch.yml` → 重启——控制台的「应用」按钮做的只是最后这一步：先预检，再确认一次。

## 目录

- [工作原理](#工作原理)
- [快速开始](#快速开始)
- [roster 文件](#roster-文件)
- [控制台](#控制台)
- [命令行](#命令行)
- [兼容性与限制](#兼容性与限制)

## 工作原理

1. `roster.json` 是角色及其默认模型的唯一真源。
2. `dsh-roster gen` 往模板 patch 里填入每份 roster 一个主 preset——persona、每个角色一个带 `modelSelection: true` 和默认 `agentOptions` 的 `delegate_<role>` 槽——写出 bundle 的 `cordis.patch.yml`。`--check` 在内存里重新生成，磁盘上的文件漂移了就失败。
3. 重启后所有 preset 都已注册。**切换 roster 只是新建会话时选另一个 preset——不用重启。** 只有结构性修改（增删 roster 或角色、改 persona）才需要 `gen` 加重启。日常换模型不需要：每个槽都开了 `modelSelection: true`，lead 调用时传 provider / model 即可，roster 里的值只是默认。
4. 控制台页面编辑 `roster.json`、跑 `gen`，并在确认后重启应用。

## 快速开始

要求：DSH `0.3.0-rc.4` 或更新的 `0.3.0-rc.*`；Node 24（随 DSH 自带）。无构建步骤，无第三方依赖。

1. 把 bundle 装进 profile（首个版本发布前从本地检出装）：

   ```bash
   dsh plugin --profile <profile> add /path/to/dsh-roster
   ```

   已经依赖本包的工作区可以像其他 bundle 一样用 `link:` 依赖引入。

2. 把插件指向你的文件。插件 Config 写在 bundle 自己的 `cordis.patch.yml` 或你的 profile patch 里；按 id 覆盖会替换整个 `config`，所以要重述每个字段：

   ```yaml
   - id: roster
     name: '@yzqzy/dsh-roster'
     config:
       rosterPath: /abs/path/roster.json
       templatePath: /abs/path/cordis.template.yml
       patchPath: /abs/path/cordis.patch.yml
       restartCommand: bash bin/dsh-workbench stop && bash bin/dsh-workbench start   # 可选
   ```

   相对路径相对 profile 目录解析。没有 `restartCommand` 时控制台仍可保存和生成，但「应用」不可点。

3. 写 `roster.json`（见下）和一份模板：你现有的 patch，加两个占位符 `{{DEFAULT}}` 和 `{{PRESETS}}`。

4. 生成，然后重启 DSH：

   ```bash
   npx dsh-roster gen --roster roster.json --template cordis.template.yml --out cordis.patch.yml
   ```

5. 在左侧菜单打开 **roster**。「保存」写 `roster.json` 并重新生成 patch；「应用」预检、确认一次、重启。

## roster 文件

```json
{
  "default": "workbench",
  "rosters": [
    {
      "id": "workbench",
      "name": "工作台模式",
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

| 字段 | 规则 |
| --- | --- |
| `default` | 新会话默认的 roster `id`，必须存在。 |
| `rosters[].id` | `[a-z][a-z0-9-]*`。即 preset 的 `id`；patch 条目为 `preset-<id>`。 |
| `rosters[].name` | 显示在 preset 菜单里。 |
| `rosters[].order` | 菜单顺序，小的在前。 |
| `roles[].name` | `[a-z][a-z0-9_]*`，roster 内唯一。生成 `delegate_<name>` 和条目 `tool-subagent-<name>`。 |
| `roles[].description` | 进 persona 的角色行：`<name> = <description>`。 |
| `roles[].writes` | 为 `true` 时 persona 把该角色标为可写文件。 |
| `roles[].provider` / `model` / `reasoningEffort` | 该槽的默认 `agentOptions`。 |

preset 里的其余内容——lead 的规则、共用的子级 preset、providers、第三方行——都是模板里的静态文本，逐字复制。

## 控制台

页面注册在左侧菜单，是独立于会话的全局视图。

- **左列：** roster 列表，当前项高亮；可增删 roster。
- **右侧：** roster 元信息（`id` 只读，`name`、`order`）和角色表——`name`、`description`、`writes`、`provider`、`model`、`effort`。provider / model / effort 是下拉，数据来自运行中的 DSH 已配置的模型；effort 跟随所选模型。
- **保存：** 校验、写 `roster.json`、跑 `gen`。校验错误原地显示，什么都不写。
- **应用：** 只在生成的 patch 已同步时可点。它先预检——`gen --check`、`dsh --dump-config`、在跑的会话数和子级数——再弹**一个**确认框，说明改了什么、会中断什么。确认后以脱离服务进程组的方式运行 `restartCommand`；页面等服务回来后自动刷新。

重启是用户动作。插件不注册任何 agent 工具，agent 永远无法触发它。

## 命令行

```
dsh-roster gen --roster <roster.json> --template <template.yml> --out <patch.yml> [--check]
```

| 参数 | 含义 |
| --- | --- |
| `--roster` | 要读的 roster 文件。 |
| `--template` | 带 `{{DEFAULT}}` 和 `{{PRESETS}}` 的模板 patch。 |
| `--out` | 要写的 patch（原子写入：临时文件后 rename）。 |
| `--check` | 在内存里重新生成并与 `--out` 比对；不一致退出 `1` 并提示 `run gen`。 |

非法输入（`id` / `name` 格式错、角色重名、`default` 不存在）退出 `1` 并指出路径。

## 兼容性与限制

已对照 DSH `0.3.0-rc.4` 源码核实：

- preset 插件 config 里嵌套的 `!!js` 在子插件激活时求值，模板可以保留现有表达式。
- `insert` 必须是字面条目列表，所以生成器输出纯 YAML。
- `modelSelection: true` 先读调用传入的路由，没有才用 Host 默认路由；roster 里的值是默认。
- HMR 监听的是 patch 文件，不是表达式读取的文件，所以改 `roster.json` 不会热生效——只有 `gen` 加重启才会。

已知限制：

- 结构性修改需要重启进程。主会话由 `session-auto-resume` 自动续跑；其他会话的子级和在跑的 shell 任务会被中断。确认框里会写明数量。
- 共用的子级 preset 藏不掉（DSH 没有 `hidden` 字段），用 `order: 99` 排到最后。
