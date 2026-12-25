#!/usr/bin/env node
// selftest.client.mjs —— client.js / locale 的纯静态自检：不 import 项目模块、不发请求，
// 只读源文件做字符串与 JSON 断言（语法检查用进程内编译，等价 node --check 但不执行）。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const clientPath = path.join(here, 'client.js');
const zhPath = path.join(here, 'locale', 'zh-CN.json');
const enPath = path.join(here, 'locale', 'en-US.json');

let failures = 0;
function check(name, ok, detail = '') {
  if (ok) console.log(`ok - ${name}`);
  else {
    failures += 1;
    console.error(`FAIL - ${name}${detail === '' ? '' : `: ${detail}`}`);
  }
}

function inlineDict(text, beginMark, endMark) {
  const begin = text.indexOf(beginMark);
  const end = text.indexOf(endMark);
  if (begin === -1 || end === -1 || end < begin) return null;
  const chunk = text.slice(begin + beginMark.length, end);
  const start = chunk.indexOf('{');
  const last = chunk.lastIndexOf('}');
  if (start === -1 || last <= start) return null;
  try {
    return JSON.parse(chunk.slice(start, last + 1));
  } catch {
    return null;
  }
}

function diffHint(zhKeys, enKeys) {
  const onlyZh = zhKeys.filter(key => !enKeys.includes(key));
  const onlyEn = enKeys.filter(key => !zhKeys.includes(key));
  return `仅 zh: ${onlyZh.join(',')}；仅 en: ${onlyEn.join(',')}`;
}

const source = fs.readFileSync(clientPath, 'utf8');

// 1. 语法可编译（只编译、不执行——工厂里的 window.__ModuleLoader__ 不会被触碰）
let compiled = true;
let compileError = '';
try {
  new Function(source);
} catch (err) {
  compiled = false;
  compileError = String(err?.message ?? err);
}
check('client.js 可编译（不执行）', compiled, compileError);
check('client.js 是 __ModuleLoader__ 模块形态', source.includes('window.__ModuleLoader__.load(') && source.includes('factory(require)'));

// 2. 禁用字符串：不得 require 官方 UI 包、不得用 xyflow / canvas / iframe / 直接改 body
const FORBIDDEN = ['dsh-client-ui-primitives', '@xyflow', 'document.body.appendChild', '<canvas', 'iframe'];
for (const needle of FORBIDDEN) check(`禁用字符串不存在：${needle}`, !source.includes(needle));

// 3. 注册形态：module id = 包名；sidebar.panellist 入口 + main 主面板（key = PAGE_ID）；inject 名单
check("module id = '@yzqzy/dsh-roster'", source.includes("id: '@yzqzy/dsh-roster'"));
check("sidebar.panellist 入口注册存在", source.includes("ctx.slots.inject('sidebar.panellist'"));
check('main 主面板注册存在且 key=PAGE_ID', source.includes("ctx.slots.inject('main'") && source.includes('key: PAGE_ID'));
check("inject = slots/layout/locale/remote/remote.models", source.includes("inject: ['slots', 'layout', 'locale', 'remote', 'remote.models']"));
check('词典经 ctx.locale.register 注册', source.includes('ctx.locale.register(NS,') && source.includes('ctx.locale.bind(NS)'));

// 4. locale 文件：合法 JSON、键集合一致、值均为非空字符串
const zh = JSON.parse(fs.readFileSync(zhPath, 'utf8'));
const en = JSON.parse(fs.readFileSync(enPath, 'utf8'));
const zhKeys = Object.keys(zh).sort();
const enKeys = Object.keys(en).sort();
check('locale 为非空对象', zhKeys.length > 0 && enKeys.length > 0);
check('locale 键集合一致', JSON.stringify(zhKeys) === JSON.stringify(enKeys), diffHint(zhKeys, enKeys));
check('locale 值均为非空字符串', zhKeys.every(key => typeof zh[key] === 'string' && zh[key] !== '' && typeof en[key] === 'string' && en[key] !== ''));

// 5. client.js 内联词典与 locale 文件逐字一致（防漂移）
const zhInline = inlineDict(source, '@roster-locale-zh-begin', '@roster-locale-zh-end');
const enInline = inlineDict(source, '@roster-locale-en-begin', '@roster-locale-en-end');
check('内联 zh 词典与 locale/zh-CN.json 一致', zhInline !== null && JSON.stringify(zhInline) === JSON.stringify(zh));
check('内联 en 词典与 locale/en-US.json 一致', enInline !== null && JSON.stringify(enInline) === JSON.stringify(en));

// 6. 页面用到的每个 t('...') 键都必须同时存在于两个 locale
const usedKeys = [...source.matchAll(/\bt\('([^']+)'\)/g)].map(match => match[1]);
check('client.js 存在 t() 调用', usedKeys.length > 0);
const missing = [...new Set(usedKeys)].filter(key => !(key in zh) || !(key in en));
check('所有 t() 键在两个 locale 中都存在', missing.length === 0, missing.join(', '));

// 7. 新增键：childPreset 行与「初始化文件」按钮（两语言齐全且确实被页面使用）
const NEW_KEYS = ['child.label', 'child.hint', 'roster.init', 'roster.initDone'];
check('新增键在两个 locale 中都存在', NEW_KEYS.every(key => key in zh && key in en),
  NEW_KEYS.filter(key => !(key in zh) || !(key in en)).join(', '));
const unusedNew = NEW_KEYS.filter(key => !usedKeys.includes(key));
check('新增键都被 t() 使用', unusedNew.length === 0, unusedNew.join(', '));
check('init 路由 / api / patchTopLevel 已接入', source.includes("init: '/dsh-roster/init'")
  && source.includes('init: () => post(ROUTE.init')
  && source.includes("patchTopLevel('childPreset'"));

// 8. 新增键：planMode 开关与 leadRules 文本域（两语言齐全且确实被页面使用）
const PLAN_RULE_KEYS = ['roster.planMode', 'roster.planModeHint', 'roster.leadRules', 'roster.leadRulesHint'];
check('planMode / leadRules 键在两个 locale 中都存在',
  PLAN_RULE_KEYS.every(key => key in zh && key in en),
  PLAN_RULE_KEYS.filter(key => !(key in zh) || !(key in en)).join(', '));
const unusedPlanRule = PLAN_RULE_KEYS.filter(key => !usedKeys.includes(key));
check('planMode / leadRules 键都被 t() 使用', unusedPlanRule.length === 0, unusedPlanRule.join(', '));
check('normalizeRoster 携带 planMode（仅 === true）', source.includes('planMode: it.planMode === true'));
check('normalizeRoster 规范化 leadRules（仅字符串 + trim + 丢空行）',
  source.includes(".filter(rule => typeof rule === 'string')")
  && source.includes('.map(rule => rule.trim())')
  && source.includes(".filter(rule => rule !== '')"));
check('newRosterItem 默认 leadRules=[] 与 planMode=false', source.includes('leadRules: [], planMode: false'));
check('leadRules 本地预检拒绝 @@', source.includes('.leadRules[') && source.includes('@@'));
check('planMode 开关 role=switch + aria-checked',
  source.includes("role: 'switch'") && source.includes("'aria-checked'"));
check('leadRules 文本域本地草稿态（失焦 / Ctrl+Enter 提交 split）',
  source.includes('roster-textarea')
  && source.includes("split('\\n')")
  && source.includes('onBlur: commit')
  && source.includes('e.ctrlKey || e.metaKey'));

// 9. effort 字段错位修复 + 术语去行话 + 底部按钮不被截 + description 单元格单一输入
check('effort 读写映射 reasoningEffort（不再写无效字段）',
  source.includes("kind === 'effort' ? 'reasoningEffort' : kind")
  && source.includes('row[key]')
  && source.includes('onPatch({ [key]: v })')
  && !source.includes('onPatch({ [kind]: v })'));
check('effort 裸字段访问为 0（row.effort / { effort:）', !/\brow\.effort\b/.test(source) && !/\{\s*effort:/.test(source));
check('下拉 label 只显示展示名，id 进 option title',
  source.includes('title: o.title') && source.includes('title: group.id')
  && source.includes('title: m.id') && source.includes('title: e.id')
  && !source.includes('(${group.name} (') && !source.includes('(${m.name} ('));
check('角色表列宽加宽（provider 150 / model 200 / effort 110）',
  source.includes('width: 150') && source.includes('width: 200') && source.includes('width: 110')
  && !source.includes('width: 130') && !source.includes('width: 160') && !source.includes('width: 100'));
check('底部应用按钮行去掉深色 sticky 背景，底部正常对齐',
  source.includes('.roster-toolbar-bottom{flex-shrink:0;padding:12px 0;background:transparent}')
  && !source.includes('position:sticky;bottom:0'));
check('新方案默认键 roster.defaultName 存在且被使用',
  'roster.defaultName' in zh && 'roster.defaultName' in en && usedKeys.includes('roster.defaultName'));
check('新建方案默认 id 为 plan-N 且名字取自词典',
  source.includes('`plan-${seq}`') && source.includes("t('roster.defaultName')"));
check('中文界面去行话（方案 / 子智能体模式 / 计划模式 / 主 agent 规则）',
  zh['roster.listTitle'] === '方案列表' && zh['roster.new'] === '新建方案'
  && zh['child.label'] === '子智能体模式' && zh['roster.planMode'] === '计划模式'
  && zh['roster.leadRules'] === '主 agent 规则' && zh['apply.rosterCount'] === '方案数'
  && en['roster.listTitle'] === 'Plans' && en['roster.new'] === 'New plan' && en['child.label'] === 'Sub-agent mode');
check('description 单元格单一普通输入（note / cellStack / inputBare 绝迹）',
  !source.includes('cellStack') && !source.includes('inputBare')
  && !source.includes("variant: 'bare'") && !/\bnote:/.test(source));
check('旧数据 note 折叠进 description 且不再作为字段上送',
  source.includes("typeof r.note === 'string'") && source.includes('`${description} — ${note}`')
  && !source.includes("note: ''"));
check('表格 fixed 布局 + description 列自适应剩余宽度（无 34%）+ td 无 overflow 截断',
  source.includes('table-layout:fixed') && !source.includes("width: '34%'")
  && source.includes('.roster-roles-table td{padding:4px 6px;border-bottom:0.5px solid var(--dsw-alias-border-l2);vertical-align:middle}'));

// 10. 角色表简化 + 模型可留空 + 子智能体折叠下拉（两语言齐全且确实被页面使用）
const MODEL_CHILD_KEYS = ['child.advanced', 'child.sameAsMain', 'roles.modelPlaceholder'];
check('新键在两个 locale 中都存在',
  MODEL_CHILD_KEYS.every(key => key in zh && key in en),
  MODEL_CHILD_KEYS.filter(key => !(key in zh) || !(key in en)).join(', '));
const unusedModelChild = MODEL_CHILD_KEYS.filter(key => !usedKeys.includes(key));
check('新键都被 t() 使用', unusedModelChild.length === 0, unusedModelChild.join(', '));
check('失效键已删除（colNote / noteHint / pick，note 措辞清零）',
  !('roles.colNote' in zh) && !('roles.noteHint' in zh) && !('roles.pick' in zh)
  && !('roles.colNote' in en) && !('roles.noteHint' in en) && !('roles.pick' in en));
check('模型列占位为「不预设 / Not preset」',
  zh['roles.modelPlaceholder'] === '不预设' && en['roles.modelPlaceholder'] === 'Not preset');
check('provider / model 成对预检 + effort 不单独设置 + effortOptions 空对早退',
  source.includes('provider 与 model 必须同时填写或同时留空')
  && source.includes('roleAt}.reasoningEffort')
  && source.includes("if (provider === '' || model === '') return []"));
check('模型三列占位统一 roles.modelPlaceholder（roles.pick 不再被引用）',
  (source.match(/placeholder: t\('roles\.modelPlaceholder'\)/g) || []).length === 3
  && !source.includes("t('roles.pick')"));
check('childPreset 折叠下拉（read().presets 候选 + patchTopLevel 提交）',
  source.includes('setChildAdvanced') && source.includes('data.presets')
  && source.includes("patchTopLevel('childPreset'"));

// 11. 复制方案：左列每行有复制按钮，深拷贝角色 / 规则 / 计划模式并生成唯一 id
const COPY_KEYS = ['roster.copy', 'roster.copySuffix'];
check('复制方案键在两个 locale 中都存在',
  COPY_KEYS.every(key => key in zh && key in en),
  COPY_KEYS.filter(key => !(key in zh) || !(key in en)).join(', '));
const unusedCopy = COPY_KEYS.filter(key => !usedKeys.includes(key));
check('复制方案键都被 t() 使用', unusedCopy.length === 0, unusedCopy.join(', '));
check('copyRoster 深拷贝 roles / leadRules / planMode 并生成唯一 id',
  source.includes('const copyRoster = (index) => {')
  && source.includes('[...source.leadRules]')
  && source.includes('source.roles.map(role => ({ ...role }))')
  && source.includes('planMode: source.planMode === true')
  && source.includes("const base = source.id !== '' ? source.id : 'plan';")
  && source.includes('...presets]')
  && source.includes('while (usedIds.has(id))')
  && source.includes('`${sourceName} ${t(\'roster.copySuffix\')}`'));
check('复制按钮在方案行内（rowActions 包住 copy / delete，点击不冒泡）',
  source.includes('className: S.rowActions')
  && source.includes('className: S.copyBtn')
  && source.includes("t('roster.copy')")
  && source.includes('copyRoster(index)'));
check('复制按钮样式存在（roster-copy-btn 中性色，不沿用危险 hover）',
  source.includes('.roster-row-actions{display:flex;')
  && source.includes('.roster-copy-btn{')
  && source.includes('.roster-copy-btn:hover{color:var(--dsw-alias-label-primary)}')
  && source.includes("copyBtn: 'roster-copy-btn'"));

// 12. 应用保存后保留当前选中的方案（refresh 按 id 恢复，而不是重置到第一个）
check('应用保存后刷新按 id 恢复选中（找不到再退回原索引 / 0）',
  source.includes('const refresh = React.useCallback(async (preferred = null) => {')
  && source.includes('const byId = keepId === \'\' ? -1 : roster.rosters.findIndex(item => item.id === keepId);')
  && source.includes('const defaultIndex = roster.rosters.findIndex(item => item.id === roster.default);')
  && source.includes('setSelected(byId >= 0 ? byId : fallback)')
  && source.includes('await refresh({ id: targetId, index: selIndex });'));

// 13. 简化流程：选中方案 = 要应用的方案；应用 = 保存草稿 + 预检 + 确认重启；无单独保存/默认控件
const MODEL_KEYS = ['roster.tagApplied', 'roster.appliedHint', 'roster.pendingChanges', 'roster.pendingChangesHint',
  'roster.tagUnsaved', 'toolbar.save', 'toolbar.saving', 'save.saved', 'save.failed', 'apply.upToDate'];
check('新交互文案键在两个 locale 中都存在',
  MODEL_KEYS.every(key => key in zh && key in en),
  MODEL_KEYS.filter(key => !(key in zh) || !(key in en)).join(', '));
const unusedModel = MODEL_KEYS.filter(key => !usedKeys.includes(key));
check('新交互文案键都被 t() 使用', unusedModel.length === 0, unusedModel.join(', '));
check('列内不再有 radio / 默认按钮；没有生效方案区 / 逐方案 appliedIds',
  !source.includes('roster-radio')
  && !source.includes('setDefault')
  && source.includes('state.unsaved ? h(\'span\', { className: `${S.tag} ${S.tagUnsaved}` }, t(\'roster.tagUnsaved\')) : null)')
  && !source.includes('defaultLabel')
  && !source.includes('defaultHint')
  && !source.includes('tagRunningDefault')
  && !source.includes('tagPendingDefault')
  && !source.includes('appliedIds'));
check('应用流程：先本地预检 → 确认框；确认后才保存草稿（default=选中方案）、预检并重启',
  source.includes('const startApply = () => {')
  && source.includes('const issues = lightCheck(applyPayload);')
  && source.includes("setApplyState({ stage: 'confirm', gate: null });")
  && source.includes('const confirmApply = async () => {')
  && source.includes('const targetId = draft === null ? \'\' : (draft.rosters[selIndex]?.id ?? \'\');')
  && source.includes('const applyPayload = draft === null ? null : normalizeRoster({ ...draft, default: targetId });')
  && source.includes('await api.save(applyPayload);')
  && source.includes('await refresh({ id: targetId, index: selIndex });')
  && source.includes('const gate = await api.preflight();'));
check('确认弹窗不再显示会话 / 子 agent「未知」',
  !source.includes("t('apply.sessions')")
  && !source.includes("t('apply.subagents')")
  && !source.includes("t('apply.unknown')")
  && !source.includes('unknownOf'));
check('保存按钮保留：只保存模板（保持当前生效方案不变）；应用以选中方案为 default 保存并预检确认重启',
  source.includes('const doSave = async () => {')
  && source.includes('await api.save(normalizeRoster(draft));')
  && source.includes('await refresh({ id: targetId, index: selIndex });')
  && source.includes('await api.save(applyPayload);')
  && source.includes("t('toolbar.save')")
  && source.includes("t('save.saved')")
  && source.includes("t('save.failed')")
  && source.includes("t('toolbar.apply')")
  && source.includes('const applyUpToDate = saved !== null && saved.dirty === false && saved.applied === true && !draftChanged;')
  && source.includes("t('apply.upToDate')")
  && source.includes('disabled: !canApply || applyBusy || saveBusy'));
check('行内「已应用」只标当前运行配置的默认方案（appliedDefault）；列表头只在未应用时提示「有改动待应用」',
  source.includes('const runningDefault = saved !== null && typeof saved.appliedDefault === \'string\' ? saved.appliedDefault : null;')
  && source.includes('isApplied: runningDefault !== null && entry.id === runningDefault,')
  && source.includes("t('roster.appliedHint')")
  && source.includes("t('roster.tagApplied')")
  && source.includes('state.isApplied || state.unsaved')
  && source.includes('state.isApplied\n                        ? h(\'span\', { className: `${S.tag} ${S.tagApplied}`, title: t(\'roster.appliedHint\') }, t(\'roster.tagApplied\'))')
  && source.includes("t('roster.pendingChanges')")
  && source.includes('saved !== null && saved.applied === false'));
check('未保存按方案逐一对比（samePlan），不再只看当前选中行',
  source.includes('function samePlan(a, b) {')
  && source.includes('const savedById = saved !== null ? new Map(')
  && source.includes('const rowStateOf = (entry) => ({')
  && source.includes('!samePlan(entry, savedById.get(entry.id))')
  && !source.includes('draftDirty && index === selIndex'));
check('删除方案后选中项跟着收敛',
  source.includes('const nextSelected = index < current ? current - 1')
  && source.includes('setSelected(nextSelected)'));
check('旧的按行「待应用」键已移除',
  !('roster.tagPending' in zh) && !('roster.tagPending' in en));

// 14. 方案 id 随时可改：id 输入不再锁定，改名时同步 default / childPreset 引用
check('方案 id 输入可随时修改（不再锁定 / 不再有 __new 标记）',
  source.includes("title: t('roster.idHint')")
  && source.includes('onChange: v => patchRoster(selIndex, { id: v })')
  && !source.includes('__new')
  && !source.includes('idReadonly'));
check('改 id 时同步 default / childPreset 引用',
  source.includes('if (patch.id !== undefined && patch.id !== old.id) {')
  && source.includes('if (next.default === old.id) next.default = patch.id;')
  && source.includes("if (old.id !== '' && next.childPreset === old.id) next.childPreset = patch.id;"));
check('idHint 键在两个 locale 中都存在且被使用',
  'roster.idHint' in zh && 'roster.idHint' in en
  && usedKeys.includes('roster.idHint') && !('roster.idReadonly' in zh) && !('roster.idReadonly' in en));

if (failures > 0) {
  console.error(`selftest.client: ${failures} 项失败`);
  process.exit(1);
}
console.log(`selftest.client: 全部通过（${usedKeys.length} 处 t() 调用、${zhKeys.length} 个文案键）`);
