# dsh-roster 约定

DSH 会把本文件注入 lead 和每个子 agent。

## 这是什么

`@yzqzy/dsh-roster`：`roster.json` → `gen` → `cordis.patch.yml` 的生成器，加一个左侧「roster 控制台」页面（编辑 roster、确认后重启应用）。零第三方依赖、零构建；页面是裸 JS + 宿主 React（`React.createElement`），不 `require` 任何 `@deepseek-ai/dsh-client-ui-*`，不用 xyflow。

## 红线

- 不在 main 提交；功能分支 `feat/*` 内可以提交，合并由用户决定
- 不在会话里重启 DSH 服务；不碰任何 profile 目录（`~/.dsh-*`）下的文件
- `gen` 只做构建时生成；不要尝试运行时 `!!js` 生成（loader 原样复制 `insert`，boot 即抛错）
- 重启是 user-only 动作：永远不注册成 agent 工具
- 模板里的 `!!js` 行、注释、缩进逐字保留；产物只由 `gen` 写出

## 写作约定

- 中文、简洁、结论先行
- README 双语：`README.md` 英文、`README.zh.md` 中文；改一边必须带另一边，章节一一对应
- commit message：`feat:` / `fix:` / `docs:` 前缀 + 中文正文，正文按分点列改动
- README 引用的路径、命令、配置项先 grep 确认存在

## 改动后必跑

```bash
node --check gen.mjs index.js client.js
node selftest.mjs
git diff --check
```
