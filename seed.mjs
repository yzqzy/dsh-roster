// @yzqzy/dsh-roster 空态示例 roster：只含角色结构，不含任何模型（provider / model / effort 留空）
// = 该角色不预设模型：lead 每次调用经 modelSelection 现场挑，否则 Host 子级默认模型，再否则继承父会话模型。
// 顶层 childPreset 留空 = 子级继承父 preset。模型三字段整体可选，这份示例可以直接通过 validate。
export const SEED_ROSTER = Object.freeze({
  default: 'roster',
  childPreset: '',
  rosters: [
    {
      id: 'roster',
      name: '分工模式',
      order: 1,
      roles: [
        { name: 'planner', description: 'plan, options, acceptance criteria', writes: false, provider: '', model: '', reasoningEffort: '' },
        { name: 'researcher', description: 'codebase, deps, logs, web', writes: false, provider: '', model: '', reasoningEffort: '' },
        { name: 'reviewer', description: 'independent review', writes: false, provider: '', model: '', reasoningEffort: '' },
        { name: 'coder', description: 'implementation, fixes, refactors (the only code writer)', writes: true, provider: '', model: '', reasoningEffort: '' },
        { name: 'polish', description: 'wording-only prose edits', writes: false, provider: '', model: '', reasoningEffort: '' },
      ],
    },
  ],
});

/** 返回示例 roster 的深拷贝：页面草稿的起点，改拷贝不影响 SEED_ROSTER。 */
export function seedRoster() {
  return JSON.parse(JSON.stringify(SEED_ROSTER));
}
