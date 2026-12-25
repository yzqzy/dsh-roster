---
description: "一份 roster.json，多个备选方案 + 一个默认会话模式：为 DSH 委派工具提供带默认模型的角色表、构建时生成器，以及一个确认后重启应用的左侧控制台。"
---

# dsh-roster

[English](README.md) | 中文

## 概述

*方案*（在 `roster.json` 里存为 roster）是 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)（DSH）委派用的角色表：lead 有哪些 `delegate_*` 工具、每个角色做什么、是否可写文件、默认预设哪个 provider / model / reasoning effort（三者整体可选）。`dsh-roster` 只把 `default` 指向的默认方案变成一个会话模式（preset）；其它方案留在同一个 `roster.json` 里作为可切换的备选配置，并在左侧菜单提供「角色编排」页面来编辑。会话模式 id 固定——`roster.json` 顶层可选字段 `presetId`（缺省 `roster`）——应用别的方案只换 preset 内容、不换 id，重启后已有会话自动沿用新模板。

preset 无法在运行时生成：DSH 的 loader 原样复制 `insert` 条目，不会求值其中的 `!!js`。所以 `dsh-roster` 在**启动前**生成 patch——`roster.json` → `gen` → `cordis.patch.yml` → 重启——控制台的「应用」按钮做的只是最后这一步：先确认一次，确认后才校验、保存、预检并重启。

本工具面向自带 bundle / 应用目录的作者：生成器把 patch 写进你的 bundle；它自己不会创建 bundle。

## 目录

- [工作原理](#工作原理)
- [快速开始](#快速开始)
- [roster 文件](#roster-文件)
- [模板](#模板)
- [HTTP API](#http-api)
- [首次使用](#首次使用)
- [控制台](#控制台)
- [命令行](#命令行)
- [兼容性与限制](#兼容性与限制)

## 工作原理

1. `roster.json` 是方案、角色及其默认模型的唯一真源。
2. `dsh-roster gen` 把应用目录的主段模板（宿主配置 + `@@PRESETS@@`）和包内骨架（通用 lead persona、精简工具列表、每个角色一个带 `modelSelection: true`、角色预设了模型时再带默认 `agentOptions` 的 `delegate_<role>` 槽）合成 bundle 的 `cordis.patch.yml`。`--check` 在内存里重新生成，磁盘上的文件漂移了就失败。
3. 重启后默认方案对应的那个 preset 已注册；备选方案不生成 preset，只在控制台里保存。**「保存」只写模板（`roster.json` + patch），不改当前生效方案；「应用」先弹确认框，确认后才把当前选中方案设为 `default`、自动保存、预检并重启切换/生效**；运行中 lead 临时换模型仍可在每次调用传 provider / model / effort，方案里的值只是默认。
4. 「角色编排」页面编辑 `roster.json`、跑 `gen`，并在确认后重启应用。

## 快速开始

要求：DSH `^0.3.0-rc.4`（见 package.json 的 `engines.dsh`，旧版本加载时会拒绝）；Node 24（随 DSH 自带）。无构建步骤，无第三方依赖。macOS、Linux、Windows 均可用。

不用等 npm 发布：克隆本仓库，把该检出装进一个 DSH profile 即可试用。下面的命令直接跑检出里的 `gen.mjs`。

1. 克隆，然后把 bundle 装进 profile：

   ```bash
   git clone https://github.com/yzqzy/dsh-roster.git
   dsh plugin --profile <profile> add /path/to/dsh-roster
   # 或发布后从 npm：
   dsh plugin --profile <profile> add @yzqzy/dsh-roster
   ```

   已经依赖本包的工作区可以像其他 bundle 一样用 `link:` 依赖引入。

2. 把插件指向你的文件。插件 Config 写在 profile patch 里，或写进应用模板的主段（这样 `gen` 会把它带进生成的 patch）；按 id 覆盖会替换整个 `config`，所以要重述每个字段：

   ```yaml
   - id: roster
     name: '@yzqzy/dsh-roster'
     config:
       rosterPath: /abs/path/roster.json
       templatePath: /abs/path/cordis.template.yml
       patchPath: /abs/path/cordis.patch.yml
       restartCommand: npm run restart   # 可选
       appliedMarkerPath: /abs/path/dsh-roster-applied.json   # 可选，缺省落系统临时目录
   ```

   该命令通过你的 shell 执行，须能重启服务本 profile 的**整个 DSH 宿主**（不只是本插件），用你系统上能跑的命令。

   相对路径相对 profile 目录解析，绝对路径原样保留。插件零依赖、不声明 Config schema，由 `resolveConfig` 手工校验（非字符串按缺省处理）。没有 `restartCommand` 时「应用」会在保存并生成后停在预检失败，不会重启。

3. 在应用目录跑 `node /path/to/dsh-roster/gen.mjs init`——应用目录就是一个 DSH bundle 根（已有的 bundle；或你自己的目录）。新目录要先补一个 `package.json`：`"name"`、`"private": true` 和 `"dsh": { "bundle": { "patch": "./cordis.patch.yml" } }`；`dsh plugin add` 靠它加载生成的 patch。`init` 写 `roster.json`（内置示例 + `childPreset: ""`）、主段模板 `cordis.template.yml`（见[模板](#模板)）和可选的专用子级 preset `child.yml`。模板不带任何 provider：把你的 provider 行补进主段（配置了 key 的话，基础包的 DeepSeek provider 也能直接用）。手写亦可——preset / slot 骨架在包内，不用你写。

4. 生成 patch：

   ```bash
   node /path/to/dsh-roster/gen.mjs gen --roster roster.json --template cordis.template.yml --out cordis.patch.yml
   ```

5. 把应用目录作为 bundle 装进 profile，然后重启 DSH（已经装好的 bundle 可跳过）：

   ```bash
   dsh plugin --profile <profile> add /path/to/your-app
   ```

6. 在左侧菜单打开「角色编排」。选中方案后点「应用」：先弹确认框，确认后校验并写 `roster.json`（`default` 设为当前选中的方案）、重新生成 patch、预检并重启。

## roster 文件

```json
{
  "default": "roster",
  "childPreset": "roster-child",
  "rosters": [
    {
      "id": "roster",
      "name": "分工模式",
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
| `default` | 默认方案的 `id`，必须存在。只有它渲染成会话模式（preset）（会话模式 id 本身是固定的 `presetId`，不是方案 id）；其余方案留在 `roster.json` 里备选，控制台里点「应用」时自动设为当前选中的方案。 |
| `childPreset` | 可选，页面显示为「子智能体模式」。所有 `delegate_*` 槽的 `agentPreset`：专用子级 preset 的 id（`[a-z][a-z0-9-]*`）。空 / 缺省 =「与主 agent 相同」：槽里不渲染该行，子级继承父 preset。 |
| `presetId` | 可选，缺省 `roster`。生成的会话模式的固定 id（`[a-z][a-z0-9-]*`）；不得等于非空 `childPreset`，也不得用 DSH 内置模式 id（`standard` / `chat` / `ptc` / `minimal` / `cordis`）。应用别的方案只换 preset 内容，不换这个 id。 |
| `rosters[].id` | `[a-z][a-z0-9-]*`。只是方案在 `roster.json` 里的身份——不是会话模式 id；patch 条目为 `preset-<presetId>`。控制台里随时可改，应用后生效；改默认方案或子智能体模式指向的 id 时，对应顶层引用会同步跟到新 id。 |
| `rosters[].name` | 显示在 preset 菜单里的方案名。裸标量：受下方 YAML 安全规则约束。 |
| `rosters[].order` | 默认方案在 preset 菜单里的顺序，小的在前（备选方案不生成 preset）。 |
| `rosters[].leadRules` | 可选。每条一段——渲染成 persona 里编号的 `Rules:` 块，紧跟通用纪律句之后。每条单行：禁换行、禁 `@@`。空 / 缺省 = 整块不渲染。 |
| `rosters[].planMode` | 可选布尔值（缺省 `false`）。`true` 保留 preset 里的 `planning` 组（`plan-mode`）；`false` / 缺省整组移除。 |
| `roles[].name` | `[a-z][a-z0-9_]*`，方案内唯一。生成 `delegate_<name>` 和条目 `tool-subagent-<name>`。 |
| `roles[].description` | 进 persona 的角色行：`<name> = <description>`；禁换行、禁 `@@`。 |
| `roles[].writes` | 为 `true` 时 persona 把该角色标为可写文件。 |
| `roles[].provider` / `model` / `reasoningEffort` | 整体可选：该槽的默认 `agentOptions`，限 `[A-Za-z0-9._:/-]`。`provider` 与 `model` 必须同时填写或同时留空；两者填了时 `reasoningEffort` 仍可留空，但不能单独设置。三者全空 / 缺省 = 不预设模型，也不渲染 `agentOptions` 行：lead 经 `modelSelection: true` 在每次调用时选 provider / model / effort；调用都没传时用 Host 的子智能体默认模型，没有再继承父级模型。 |

以上字段由 `validate` 校验，并叠加 YAML 安全规则：`rosters[].name` 不得是 `null` / `true` / `false` / `yes` / `no` / `on` / `off` / `~`（不区分大小写），也不得是纯整数 / 小数（YAML 会做强转）。任一规则不过，`gen` 退出 `1` 并指出 JSON 路径（如 `rosters[0].roles[2].name`）。

模型字段留空 = 该角色不预设模型：每个槽都带 `modelSelection: true`，lead 每次调用现场挑 provider / model；调用没传时回落到 Host 的子级默认模型，没配默认则继承父会话的模型（语义见 `dsh-tool-subagent/README.md`：工具配置的默认 > Host `defaultModel` > 父级继承）。

主段里的其余内容——providers、共用的子级 preset、第三方行——是静态文本，逐字复制；lead 的 persona 与工具列表在包内骨架里，见[模板](#模板)。

## 模板

模板分两层，各管一半：

- **包内骨架**（`templates/preset.yml` + `templates/slot.yml`）：preset 的固定部分——通用 lead persona、精简工具列表、compaction / delegation 组、每个角色一个 `delegate_<role>` 槽。随包发布，`gen` 固定读取（路径相对包自身解析，与 cwd 无关），不可配置。
- **应用目录主段**（`cordis.template.yml`）：使用者的宿主配置——providers、可选的专用子级 preset、第三方行——加一个 `@@PRESETS@@`。`dsh-roster init` 把包内 `templates/main.yml` 复制过来当起点；`emit-template` 给已有方案文件、还没有模板的应用目录补这一份。

`gen` 用主段 + 骨架合成 patch：主段填 `@@DEFAULT@@`（固定的会话模式 id）和 `@@PLAN_ID@@`（当前生效方案 id），只把默认方案（`roster.default`）渲染成一个 preset 块接进 `@@PRESETS@@`。占位符是纯文本替换；persona 里的 `{{model}}` 原样保留。

主段占位符：

| 占位符 | 替换为 |
| --- | --- |
| `@@DEFAULT@@` | 生成的会话模式 id（顶层 `presetId`，缺省 `roster`）——固定，不是方案 id |
| `@@PLAN_ID@@` | 当前生效方案的 id（`roster.default`）；主段直接填它，preset 骨架也消费它生成 `# dsh-roster:plan=` 标记行 |
| `@@PRESETS@@` | 默认方案（`roster.default`）渲染出的一个 preset 块 |

骨架占位符（包内固定，列出供参考）：

| 骨架 | 占位符 | 替换为 |
| --- | --- | --- |
| preset | `@@ID@@` / `@@NAME@@` / `@@ORDER@@` | 会话模式 id（`presetId`）/ 当前生效方案的 name / order |
| preset | `@@PLAN_ID@@` | 当前生效方案 id，用于生成 `# dsh-roster:plan=` 标记行 |
| preset | `@@DESCRIPTION@@` | `<name>：精简工具集 + <N> 个按角色委派的 delegate_* + workflow；lead 拆任务、验收、合并`（`N` = 角色数） |
| preset | `@@ROLES_LINE@@` | `name = description`（`writes` 为 true 追加 ` (writes files)`），`; ` 连接 |
| preset | `@@LEAD_RULES@@` | 独立成行：`rosters[].leadRules` 非空 → 变成空行 + `Rules:` + 每条一行编号规则，缩进随 persona 块；空 / 缺省 → 整行删除，不留空行 |
| preset | `@@PLAN_MODE_GROUP@@` | 独立成行：`planMode: true` → 原样铺入包内的 plan mode 组；`false` / 缺省 → 整行删除 |
| preset | `@@SLOTS@@` | 每个角色渲染一个 slot，顺次拼接 |
| slot | `@@ROLE@@` | 角色名 |
| slot | `@@CHILD_PRESET@@` | roster 顶层 `childPreset` 非空 → 整行变 `agentPreset: <childPreset>`；空 / 缺省 → 整行删除（子级继承父 preset） |
| slot | `@@AGENT_OPTIONS@@` | 独立成行：`provider` + `model` 填了 → 变 `agentOptions: { provider: <provider>, model: <model> }`（effort 也填了再加 `, reasoningEffort: <effort>`）；三者全空 / 缺省 → 整行删除（不预设模型） |

preset 骨架里有两个占位符直接由方案字段填充：`@@LEAD_RULES@@` 把 `rosters[].leadRules` 渲染成 persona 里编号的 `Rules:` 块（空数组 / 缺省时整块不出现），`@@PLAN_MODE_GROUP@@` 在 `rosters[].planMode` 为 `true` 时原样铺入包内的 plan mode 组。两者都是方案级字段，同一个 bundle 里的两个方案可以不同。

规则：

- preset 块恒以恰好一个换行结尾：`@@SLOTS@@` 在 preset 骨架末行时，slot 自带的换行就是收尾，两个 preset 块之间不留空行；`@@SLOTS@@` 在骨架中间时，最后一个 slot 之后原样接骨架余下内容。
- 主段与骨架里的 `!!js` 行、注释、缩进逐字保留；产物只由 `gen` 写出。
- 骨架不做「展开」：要改包内主 preset 的 persona 或工具列表，就改包内骨架；每个方案的角色文案来自 `roles[].description`。可选的专用子级 preset 在包内 `templates/child.yml`（`init` 复制到应用目录后，把它的块挂进主段并在 roster.json 顶层写 `childPreset`）。

## HTTP API

Host 侧（`index.js`）在宿主 webServer 上注册七条 exact POST 路由，统一 `/dsh-roster/` 前缀；全部 `auth: 'required'` 且只放行 owner peer；传输层是宿主 webServer 的普通 HTTP 路由，不走 Typert remote。

| 路由 | 请求 | 成功（200） | 失败 |
| --- | --- | --- | --- |
| `/dsh-roster/read` | — | `{ ok, configured, roster, dirty, applied, appliedDefault, childPreset, seed, presets }` | — |
| `/dsh-roster/save` | `application/json` body `{ "roster": … }`，上限 64 KiB | `{ ok: true, changed, warnings }` | `400` 校验不过 `{ ok:false, errors, warnings }`；`400` / `413` body 非法 / 超限；`415` content-type 非 JSON |
| `/dsh-roster/init` | `application/json` body `{ "dir": …, "force": … }`——两者都可省 | `{ ok: true, written, skipped }`——把 `roster.json`（内置示例 + `childPreset: ""`）、`cordis.template.yml` 和 `child.yml` 写进 `dir`（缺省 = `patchPath` 同目录）；已存在的文件跳过，除非 `force` | 未配置且未给 `dir` → `400 { ok:false, error }` |
| `/dsh-roster/preflight` | — | `{ ok, dirty, errors, sessions, subagents, hasRestartCommand }` | — |
| `/dsh-roster/apply` | — | `{ ok: true, restarting: true }`——先写已应用 marker，再脱离服务进程组拉起 `restartCommand` | `409` 预检不过 `{ ok:false, errors }` |
| `/dsh-roster/seed` | — | `{ ok: true, seed }`——内置示例方案 | — |
| `/dsh-roster/consume-applied` | — | `{ ok: true, appliedAt }`——读完即删 marker | — |

全部路由通用：非 owner → `403`；非 POST → `405`；handler 抛错 → `500 { ok:false, error }`。未配置时 `read` 返回 `configured: false`，`roster` / `dirty` / `applied` / `appliedDefault` 为 `null`，`childPreset` 为 `''`。`presets` 是可用的子智能体 preset id 列表。`applied` 是整份 patch 级（当前磁盘与宿主启动时加载的逐字节一致），磁盘未应用时列表头显示「有改动待应用」；`appliedDefault` 是启动快照 patch 里生成物标记 `dsh-roster:plan=` 的方案 id，即当前运行中的方案（读不出为 `null`）；旧版生成物没有标记，回退到 `agent-preset-registry` 的 `default`。它也是列表行内「已应用」标记的来源。`sessions` / `subagents` 目前恒为 `null`（没有能安全注入的计数服务），确认弹窗不再展示这两个计数。

## 首次使用

全新应用目录的路径：`dsh plugin add` 装好插件 → 在应用目录跑 `node /path/to/dsh-roster/gen.mjs init`（或打开「角色编排」，点空态的「初始化文件」按钮——它跑的是同一个 `init`）→ 编辑 `cordis.template.yml`：模板不带任何 provider，把你的 providers 补进主段（需要专用子级时，把 `child.yml` 的块挂进主段并在 roster.json 顶层写 `childPreset`）→ 生成（`node /path/to/dsh-roster/gen.mjs gen`，bundle 里通常配成 `npm run gen`）→ 把应用目录作为 bundle 装进 profile（`dsh plugin --profile <profile> add <应用目录>`；已经装好则可跳过）→ 重启 DSH。之后在左侧菜单打开「角色编排」日常编辑。

独立安装还没有 `roster.json` 时，控制台空态提供「从示例创建 / 新建方案 / 初始化文件」。「从示例创建」会载入内置示例方案——五个角色、只含结构，provider / model / effort 全部留空。三个字段整体可选，示例可以直接应用：留空的角色不预设模型，由 lead 每次调用现场挑。填充时两个建议：reviewer 用与 writer 不同家族的模型，看得见 writer 自己看不见的问题；lead 也可以在调用里传 provider / model / effort 临时升级某个角色（比如 coder）。「应用」经确认后通过校验才写 `roster.json`、重新生成 patch 并重启。

## 控制台

页面注册在左侧菜单，是独立于会话的全局视图。

- **左列：** 方案列表列出保存的全部方案（可切换的备选配置）；点击行选中要编辑/应用的方案（单一选中高亮，初始选中当前 `default` 对应的方案）。行内「已应用」只标 id 与启动快照 patch 里 `dsh-roster:plan=` 标记一致的方案（`appliedDefault`；旧版生成物无标记时回退 registry `default`，全列表唯一，悬停「当前应用的方案（新会话默认）」），「未保存」标该方案草稿与已保存版本不同（逐方案判断）；列表头只在整份配置与磁盘不一致时提示「有改动待应用」（悬停：应用并重启后生效）。选中方案与已应用方案可以不同：选中的是下一次「应用」要切换到的方案，点「应用」后生效，已应用标记随之移动。其余方案留在 `roster.json` 里备选，不占菜单。可增删方案，也可复制方案（深拷贝角色表、规则与计划模式，紧接源方案插入，名称带「副本」，新 id 可随时改）。
- **右侧：**「基本信息」（`id`、`name`、`order`、「计划模式」、「主 agent 规则」）、「子智能体模式」（默认「与主 agent 相同」）和角色表——`name`、`description`、`writes`、`provider`、`model`、`effort`。provider / model / effort 是可选下拉，数据来自运行中的 DSH 已配置的模型；effort 跟随所选模型。
- **空态：**「从示例创建 / 新建方案 / 初始化文件」三个按钮。
- **保存 / 应用：** 位于右栏底部。「保存」= 校验草稿、写 `roster.json`、跑 `gen`，**保存模板但不切换当前生效方案**（`default` 保持不变；改的是当前生效方案时保存后列表头显示「有改动待应用」，需再「应用」重启才生效；改备选方案则只保存备选模板）。「应用」= 先弹**一个**确认框，说明本次写入内容（方案数、各方案角色数）与中断提醒；点「确定重启」后才校验草稿、把当前选中的方案设为 `default`、写 `roster.json`、跑 `gen`、预检 patch 一致性与 `restartCommand`，然后以脱离服务进程组的方式运行 `restartCommand`，页面等服务回来后自动刷新。点取消不改任何文件；校验 / 预检失败在页面内显示错误，不重启；已与运行配置一致（没有改动且选中方案就是当前默认）时「应用」禁用并提示无需应用。

重启是用户动作。插件不注册任何 agent 工具，agent 永远无法触发它。

## 命令行

```
# 直接从检出跑（不需要 npm 发布或 bin 链接；`gen` 子命令可省）
node /path/to/dsh-roster/gen.mjs gen --roster roster.json --template cordis.template.yml --out cordis.patch.yml
node /path/to/dsh-roster/gen.mjs --help
# 应用目录已以 link: 依赖本包时，bin 链接也可用
npx dsh-roster gen --roster roster.json --template cordis.template.yml --out cordis.patch.yml
```

| 子命令 | 作用 |
| --- | --- |
| `gen`（默认，可省略） | `roster.json` + 主段模板 → patch。 |
| `init [--dir <dir>] [--force]` | 全新 bundle 的起点：在 `<dir>`（缺省 `.`）写 `roster.json`（内置示例 + `childPreset: ""`）、`cordis.template.yml`（`templates/main.yml` 副本）、`child.yml`（`templates/child.yml` 副本）。已存在的文件跳过，`--force` 覆盖。 |
| `emit-template [--out <file>] [--force]` | 把 `templates/main.yml` 复制到 `--out`（缺省 `./cordis.template.yml`），与 init 的模板步等价——给已有 roster、还没有模板的应用目录。已存在时拒绝覆盖，`--force` 放行。 |

| 参数（gen） | 含义 |
| --- | --- |
| `--roster` | 要读的 roster 文件。 |
| `--template` | 主段模板（见[模板](#模板)）。 |
| `--out` | 要写的 patch（原子写入：临时文件后 rename）；`--check` 时是要比对的 patch。 |
| `--check` | 在内存里重新生成并与 `--out` 比对：一致打印 `一致` 退出 `0`，不一致退出 `1` 并提示 `run gen`。 |
| `--force` | init / emit-template：覆盖已存在的文件（emit-template 缺它时对已存在目标退出 `1`）。 |
| `--help` | 打印用法。 |

非法输入（`id` / `name` / `childPreset` / `presetId` 格式错、`presetId` 等于 `childPreset` 或 DSH 内置模式 id、方案 id 或角色名重复、`default` 不存在、YAML 安全规则不过）退出 `1` 并指出路径。

| 包导出 | 指向 |
| --- | --- |
| `@yzqzy/dsh-roster`（`.`） | `index.js`——Host 插件入口（HTTP 路由） |
| `@yzqzy/dsh-roster/gen` | `gen.mjs`——生成器 API + CLI |
| `@yzqzy/dsh-roster/package.json` | `package.json` |

## 兼容性与限制

已对照 DSH `0.3.0-rc.4` 源码核实；包内声明的支持范围是 `engines.dsh: ^0.3.0-rc.4`：

- preset 插件 config 里嵌套的 `!!js` 在子插件激活时求值，模板可以保留现有表达式。
- `insert` 必须是字面条目列表，所以生成器输出纯 YAML。
- `modelSelection: true` 先读调用传入的路由，没有才用 Host 默认路由；roster 里的值是默认。
- HMR 监听的是 patch 文件，不是表达式读取的文件，所以改 `roster.json` 不会热生效——只有 `gen` 加重启才会。

平台说明：

- 插件与生成器是纯 Node / 浏览器代码，macOS、Linux、Windows 均可用。
- 生成的 preset 在 POSIX 启用 `tool-bash`，在 Windows 启用 `tool-pwsh`。
- `restartCommand` 走平台 shell，用你系统上 shell 能执行的命令。
- 写 patch 文件在 Windows 上对文件锁有重试：原子写入的临时文件 + rename 在 `win32` 对 `EPERM` / `EACCES` / `EBUSY` 短退避重试。

已知限制：

- 结构性修改需要重启进程。主会话由 `session-auto-resume` 自动续跑；其他会话的子级和在跑的 shell 任务会被中断。确认框里有这条中断提醒（不再显示「会话 / 子 agent：未知」计数）。
- 共用的子级 preset 藏不掉（DSH 没有 `hidden` 字段），用 `order: 99` 排到最后。
