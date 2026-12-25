角色编排：roster.json 保存多个备选方案，gen 只把生效方案（default）生成会话模式（preset）和 delegate_* 委派工具；左侧页面编辑，确认后重启应用。

## 这是什么

DSH Web UI 左侧栏的一个管理页面（`sidebar.panellist` 入口 + `main` 主面板）。它通过本插件的宿主路由编辑方案（`roster.json`）—— `/dsh-roster/read`、`/dsh-roster/save`、`/dsh-roster/preflight`、`/dsh-roster/apply`、`/dsh-roster/seed`、`/dsh-roster/consume-applied`、`/dsh-roster/init`（全部 POST + JSON，仅 owner）——并在明确确认后重启 DSH 以应用已保存的方案。

截图：待补

## 配置字段

| 字段 | 含义 |
| --- | --- |
| `rosterPath` | `roster.json` 路径（相对路径相对 profile 目录展开）。 |
| `templatePath` | `gen` 消费的补丁模板路径。 |
| `patchPath` | 生成的 `cordis.patch.yml` 路径。 |
| `restartCommand` | `/dsh-roster/apply` 以 detached 方式拉起的重启命令（应用必填）。 |
| `appliedMarkerPath` | 重启后页面轮询的 marker 文件（缺省为系统临时目录）。 |

`rosterPath`、`templatePath`、`patchPath` 三个字段没有配齐之前，页面只显示一个列出这些字段的说明面板。

## 方案级字段与初始化文件

- **子智能体模式** — `roster.json` 顶层的可选 `childPreset` 在角色表上方以折叠行编辑（标签「子智能体模式」）：摘要显示「与主 agent 相同」（或已选 preset id），旁边的小「高级」按钮展开一个下拉——第一项「与主 agent 相同」，其后是 `/dsh-roster/read` 返回的 preset id 列表（`presets`；该列表缺失或为空时，非空的当前值仍会以 `*` 兜底选项保留）。它是所有方案共享的顶层字段，不是方案级字段：留空表示子智能体与主 agent 用同一会话模式；非空时需匹配 `/^[a-z][a-z0-9-]*$/`（本地预检 issue 路径 `childPreset`），并随每次保存载荷提交。
- **生效方案** — 「基本信息」卡片里 `id / 名称 / 排序` 下方是「生效方案」行：当前草稿生效方案显示「生效中」或「待生效」徽标，其余方案显示「设为生效」按钮（都读写草稿的 `default`）；提示「只有生效方案会生成为会话模式；保存并应用后切换」。旧版每行前的 radio 已移除，左列只保留「点击行切换编辑对象」这一个选择。
- **计划模式与主 agent 规则** — 「基本信息」卡片里还有两个可选的方案级字段：「计划模式」开关（`role="switch"`，默认关——提示「开启后可用计划模式（exit_plan_mode）」）和「主 agent 规则」多行文本框（一行一条，占位提示「每行一条；留空则只用包内默认的一句纪律」；输入只存本地草稿，失焦或 Ctrl+Enter 才提交）。保存时逐条 trim 并丢弃空行（`leadRules`，默认 `[]`，仅字符串；含 `@@` 的规则会被本地预检以 `rosters[i].leadRules[j]` 拒绝），`planMode` 只以 `true` / `false` 落盘（默认 `false`）。两者都随每次保存载荷提交：`leadRules` 在 preset 人格里渲染成编号的 `Rules:` 块，`planMode` 追加 plan-mode 工具组。
- **新建方案与目录列** — 「新建方案」会创建名为「新方案」的草稿，id 为 `plan-<n>`（保证唯一，随时可改），order 取现有最大值 +1。角色表列为 `name | description | writes | provider | model | effort | ×`，description 是单个普通输入框；provider / model / effort 下拉只显示展示名（id 放进 option 的悬浮提示），effort 列读写 roster 字段 `reasoningEffort`。模型列留空时显示「不预设」占位：provider / model 同时留空的角色即「不预设模型」，每次调用时再选模型；provider 与 model 必须同时填写或同时留空（本地预检报错），`reasoningEffort` 可选（provider / model 为空时不能单独设置）。底部「保存 / 应用」按钮行 sticky 固定，不再被截。
- **复制方案** — 方案行尾的「复制」按钮把该方案的角色表、主 agent 规则与计划模式深拷贝成新方案，紧接源方案插入并选中；id 由源 id 派生（`<id>-copy`，与现有方案或 preset id 冲突时追加 `-2` / `-3`…，源 id 为空时为 `plan-copy`），名称追加「副本」，order 取现有最大值 +1。复制出的方案是保存的备选配置，不会自动生效、也不生成会话模式；需在右侧「设为生效」后保存并应用。行内显示「未保存」。
- **id 随时可改** — 「基本信息」里的 id 输入不再在保存后锁定（仅做正则 / 重复预检，与其它字段一样保存并应用后生效）。改 id 时若该方案正是 `default` 或 `childPreset` 指向的 id，对应顶层引用会同步跟到新 id；`childPreset` 为空（与主 agent 相同）时不会被误改。
- **方案列表与状态 pill** — 左侧「方案列表」列出全部保存的方案（可切换的备选配置），点击行切换右侧编辑对象（单一选中高亮）。行内状态：「生效中」只标当前运行配置里的生效方案（`/dsh-roster/read` 的 `appliedDefault`，来自宿主启动快照的 patch，全列表唯一，悬停提示「当前运行的生效方案（唯一生成的会话模式）」）；「待生效」标草稿 `default` 新选、但尚未应用的生效方案（仅当它与 `appliedDefault` 不同，和右侧「生效方案」同源，悬停提示草稿新方案保存并应用后切换）；「未保存」标该方案草稿与已保存版本规范化对比不同（逐方案判断，不再只看当前选中行）。列表头是整份配置的全局状态：`applied === true` 显示「已应用」，`false` 显示「有改动待应用」（悬停：当前运行的配置与磁盘不一致；应用并重启后生效）。**只有生效方案（`default`）会渲染成会话模式并进入 DSH 的模式菜单**；其它方案留在 `roster.json` 里备选，不生成 preset、不进菜单。切换生效方案只改草稿：「待生效」立即跟到新方案，「生效中」仍在运行中的方案；保存后列表头显示待应用，「应用」重启后「生效中」才移到新方案，菜单里的会话模式也从旧方案替换成新方案（两者一致时只显示「生效中」）。保存后的重读会按 id 保留当前选中方案（找不到再退回原索引 / 第一个）；删除方案后选中项按删除位置收敛。
- **初始化文件** — 尚无方案文件时，空态在「从示例创建」「新建方案」之后显示第三个按钮「初始化文件」。它 POST `/dsh-roster/init`（body `{}`）；宿主把 seed 方案与模板主段写入应用目录，返回 `{ ok, written, skipped }`。成功后页面 toast「已写入：<files>」并刷新；失败时在页面内联展示错误。

## 应用流程

1. **保存** — 宿主校验 roster（`errors` / `warnings` 原样以红 / 琥珀色显示），原子写 `roster.json` 并重新生成产物。
2. **应用** — 只有产物与 roster.json 一致（`dirty: false`）时可用；点击先跑 `preflight`，未过就展示错误。
3. **确认** — 一个弹窗列出本次写入内容（生效方案、保存的方案数、每个方案的角色数）、会话 / 子 agent 计数（拿不到时显示「未知」），并提醒：主会话自动续跑；其他会话的子级与在跑的 shell 任务会被中断。只有生效方案会写入生成物的 preset。
4. **重启** — `apply` 以 detached 方式拉起 `restartCommand`；页面显示「重启中…」，每秒轮询 `consume-applied`；拿到 `appliedAt` 就刷新页面，90 秒超时后提供重试按钮。
5. **再次打开** — 应用后重新打开页面，会从同一个 marker 读到时间并以 toast 显示「已应用 HH:MM」。
