# 重构任务书：模板分层（骨架进包、主段留应用目录）

状态：**进行中**。2026-12-24 调研结论（R2）的落地。按重构做，**不保留内嵌骨架的向后兼容**。

## 1. 原则

- 骨架（DSH preset 知识）在包里 `templates/`；roster.json + 产物在应用目录；profile 不放任何东西
- 应用目录的 `cordis.template.yml` **只有主段**（使用者的宿主配置 + 一个 `@@PRESETS@@`）
- 应用按钮只做校验 + 重启，不写模板
- 菜单名「角色编排」；包名、路由、`roster.json` 文件名、locale 命名空间 `roster` 不动

## 2. 事实依据（DSH 0.3.0-rc.4）

| 事实 | 依据 |
| --- | --- |
| `agentPreset` 省略 → 子级继承父 preset；专用子级必须自己定义 | `dsh-tool-subagent/src/preset-selection.ts:7,44` |
| 内置 `standard` preset 的 `delegation` 组按 id 不可达（`flatten` 只递归 group 条目） | `dsh-app-boot/lib/index.js:351-361` |
| `tool-subagent` 一行 = 工具名 + 可选 `agentPreset` / `agentOptions` / `modelSelection` | `dsh-tool-subagent/README.md:52-77` |

## 3. 目标结构

```
dsh-roster/
├── templates/
│   ├── preset.yml      主 preset 骨架（通用 persona + 精简工具列表 + @@CHILD_PRESET@@）
│   ├── slot.yml        角色槽骨架（7 行；@@CHILD_PRESET@@ 为空时整行删除）
│   ├── child.yml       可选的瘦身子级 preset（无委派 / plan / ask_user）
│   └── main.yml        全新 bundle 的最小主段（init 用）
├── gen.mjs             重构：删三段解析；骨架从 templates/ 读；init / emit-template 子命令
└── …

应用目录（工作台 / 任何 bundle 根）/
├── roster.json         { default, childPreset?, rosters[] }
├── cordis.template.yml 只有主段 + @@PRESETS@@（工作台从 334 行瘦到约 200 行）
└── cordis.patch.yml    产物
```

## 4. 数据模型变更

`roster.json` 顶层加可选 `childPreset: string`（preset id，如 `workbench-child`）。缺省空 → 槽骨架里 `agentPreset:` 整行删除（子级继承父）。工作台的 roster.json 写 `"childPreset": "workbench-child"`。

## 5. 解析规则（gen.mjs）

```
主段：--template / Config.templatePath（缺省 ./cordis.template.yml）
骨架：templates/preset.yml + templates/slot.yml（包内固定，不可配置）
```

骨架不做「展开」：要改 persona 就改主段里的子级 preset 和 roster 的 description / note；主 preset 的 persona 是包的通用立场，所有用户共享。`emit-template` 只是「把 `templates/main.yml` 复制到应用目录」，与 `init` 的模板步等价，给已有 roster、还没有模板的用户用。

## 6. 任务卡

### C4 gen（先派）

写入范围：`gen.mjs`、`templates/*`、`selftest.mjs`、`test/fixtures/*`、`package.json`（files 加 templates；exports 不动）、`README.md`、`README.zh.md`。

- 删 `@@PRESET_TEMPLATE@@` / `@@SLOT_TEMPLATE@@` / `@@END@@` 三段解析与 (e) 组测试；`renderTemplate(mainText, roster, skeletons)` 接收骨架对象 `{ preset, slot }`；`generate()` 从 `templates/` 读骨架（路径相对 `gen.mjs` 自身）。
- 槽骨架 `@@CHILD_PRESET@@` 处理：非空 → `agentPreset: <id>`；空 → 整行删除（复用 `@@NOTE@@` 的删行逻辑，抽成通用 `dropLineIfEmpty`）。
- `templates/preset.yml`：persona 只含「You are the lead coding agent ({{model}}). Plan, delegate, gate, and integrate.」+ `Roles (delegate_* tools): @@ROLES_LINE@@` + 一句委派纪律（「Delegate only for independent reasoning, a second opinion, or a write boundary; do small work yourself.」）；工具列表 = `standard` 的精简版（agent-instructions / time-context / tool-bash / tool-pwsh / tool-fs / tool-fs-search / tool-jobs / tool-web / tool-todo / tool-ask-user / skill-filesystem / tool-skill / compaction 组 / delegation 组），**不含** plan mode 与 `cua`。`description` 字段格式不变。
- `templates/child.yml`：工作台现有子级 preset 的通用化——保留结构，persona 换成通用的「You are a delegated subagent… follow the task card…」，去掉工作台特有措辞。它是独立文件，`gen` **不**读它；`init` 时把它复制到应用目录供用户挂进主段。
- `templates/main.yml`：`agent-preset-registry` 的 `default: @@DEFAULT@@` + `- insert:` + `@@PRESETS@@` + 注释掉的 providers / subagent / child preset 占位（不替用户选 provider）。
- 子命令：`dsh-roster init [--dir .]`——目录下没有 `roster.json` / `cordis.template.yml` 时写 seed roster（含 `childPreset: ""`）与 `templates/main.yml` 的副本；已存在则跳过并提示；`--force` 覆盖。`dsh-roster emit-template [--out cordis.template.yml]`：复制 `templates/main.yml`（与 init 的模板步等价，单独给已有 roster 的用户）。`gen` 仍是默认子命令。
- selftest：黄金对拍改为「`test/fixtures/main.yml`（工作台主段瘦身后）+ 包内骨架 + 当前 roster」→ 产物与工作台 `cordis.patch.yml` 的 `preset-workbench` 块比对，差异只允许：persona 文本不同（规则 1–7 → 一句纪律）、工具列表少了 plan mode 组。(c)(d)(g) 组按新 API 调整；新增 `childPreset` 空/非空两用例、`init` 的跳过/覆盖两用例。
- 验收：`node selftest.mjs` 全过；`node gen.mjs --help` 列出三个子命令；`git diff --check`。提交 `refactor(gen): 骨架进包，模板只剩主段`。

### C5 host（C4 交回后派）

写入范围：`index.js`、`selftest.mjs`（(f) 组调整 + 新 (h)）、`seed.mjs`、`README*`。

- Config：`templatePath` 缺省 = `patchPath` 同目录的 `cordis.template.yml`；`rosterPath` 缺省 = 同目录 `roster.json`。
- `seed.mjs`：`SEED_ROSTER` 加 `childPreset: ""`。
- `read` 返回加 `childPreset`（来自 roster）。
- 新路由 `POST /dsh-roster/init`（owner）：等价 CLI `init`，参数 `{ dir?, force? }`，`dir` 缺省 = `patchPath` 同目录；返回 `{ ok, written: [...], skipped: [...] }`。
- selftest (h)：Config 缺省路径；`init` 跳过 / 覆盖。

### C6 page（与 C4 并行）

写入范围：`client.js`、`locale/*`、`selftest.client.mjs`、`docs/DETAIL*`。

- `panel` 文案：「角色编排」/「Role orchestration」。
- 空态加第三个按钮「初始化文件」（调 `/dsh-roster/init`）：写 seed roster + 模板主段到应用目录，成功后 refresh。
- 角色表上方显示 `childPreset`（文本输入，placeholder「留空 = 子级继承父 preset」）。
- 详情页 docs 同步。

### 工作台（lead 做，C4 过闸后）

- `cordis.template.yml` 瘦身：删 `# @@PRESET_TEMPLATE@@` 到 `# @@END@@`，只留主段；子级 preset 保留在主段（它是工作台的）。
- `roster.json` 加 `"childPreset": "workbench-child"`。
- `npm run gen` → 产物 diff：persona 变短、plan mode 组消失、其余不变。`npm run check` 全过。

## 7. 顺序

C4 ∥ C6 → 评审 C4 → C5 → lead 工作台瘦身 → 总闸 → 用户重启验收 → push。
