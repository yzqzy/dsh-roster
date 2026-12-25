#!/usr/bin/env node
// 自测：node selftest.mjs。断言只用 node:assert；每组断言打一行 ok / not ok，失败退出非 0。
// 组：(a) 黄金对拍 (b) validate (c) renderTemplate (d) checkSync + CLI（gen / init / emit-template）
//     (f) Host 侧 (g) 空态示例 (h) Host 配置缺省 + init 路由。旧 (e)（三段式模板的 END 边界）随三段式模板一起删除。
import assert from 'node:assert';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { checkSync, emitTemplate, initFiles, loadSkeletons, renderTemplate, validate } from './gen.mjs';
import { consumeApplied, preflight, readState, registerRoutes, resolveConfig, saveRoster } from './index.js';
import { SEED_ROSTER, seedRoster } from './seed.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const fixture = name => path.join(here, 'test', 'fixtures', name);
const rosterText = readFileSync(fixture('roster.json'), 'utf8');
const roster = JSON.parse(rosterText);
const mainText = readFileSync(fixture('main.yml'), 'utf8');
const expectedText = readFileSync(fixture('expected.yml'), 'utf8');
const skeletons = loadSkeletons();

let failed = false;
function group(name, fn) {
  try {
    fn();
    console.log(`ok ${name}`);
  } catch (err) {
    failed = true;
    console.error(`not ok ${name}`);
    console.error(err && err.stack ? err.stack : err);
  }
}

const role = (name, extra = {}) => ({
  name,
  description: 'x',
  writes: false,
  provider: 'glm',
  model: 'glm-5.3-flash',
  reasoningEffort: 'high',
  ...extra,
});

// (a) 黄金对比：应用目录主段（应用目录主段）+ 包内骨架 + roster → expected.yml 逐字节一致。
// fixture roster 带 6 条 leadRules + planMode:true → 产物含编号 Rules: 块与 plan mode 组；
// 再对拍一份清空这两个字段的变体：无 Rules:、无 plan mode 组，且不留连续空行。
group('(a) golden：主段 + 包内骨架 + roster → expected.yml 逐字节一致', () => {
  assert.strictEqual(validate(roster).ok, true, 'fixture roster 本身必须合法');
  assert.ok(mainText.includes('@@DEFAULT@@') && mainText.includes('@@PRESETS@@'), '主段 fixture 必须带 @@DEFAULT@@ / @@PRESETS@@');
  assert.ok(!mainText.includes('TEMPLATE@@'), '主段 fixture 不得再有三段式骨架 marker');
  assert.strictEqual(renderTemplate(mainText, roster, skeletons), expectedText);
  assert.ok(expectedText.includes('# dsh-roster:plan=roster'), '生成物带 dsh-roster:plan= 标记（方案 id）');
  assert.ok(expectedText.includes('plan-mode'), 'planMode:true → preset 含 plan mode 组');
  assert.ok(expectedText.includes('\n                Rules:\n                1. '), 'leadRules → persona 含编号 Rules: 块');
  assert.strictEqual(expectedText.split('agentPreset: roster-child').length - 1, 5, 'childPreset 渲染成 5 个槽的 agentPreset（每角色一处）');

  // leadRules: [] + planMode:false → 空块整行删除：无 Rules:、无 plan mode 组、无连续空行
  const bare = JSON.parse(JSON.stringify(roster));
  bare.rosters[0].leadRules = [];
  bare.rosters[0].planMode = false;
  const bareOut = renderTemplate(mainText, bare, skeletons);
  assert.ok(!bareOut.includes('Rules:'), 'leadRules:[] → persona 无 Rules: 块');
  assert.ok(!bareOut.includes('plan-mode'), 'planMode:false → preset 无 plan mode 组');
  assert.ok(!bareOut.includes('\n\n\n'), '空块整行删除，不产生连续空行');
  assert.ok(
    bareOut.includes('subagents start empty.\n          - id: agent-instructions'),
    '无 Rules: 时纪律句直接接下一个插件行',
  );
});

// (b) validate 拒绝坏输入，且错误信息带 JSON 路径
group('(b) validate：坏 id / 重名角色 / 缺 default / 坏角色名 / YAML 不安全标量 / 坏 childPreset，错误带路径', () => {
  const badId = validate({
    default: 'a',
    rosters: [{ id: 'Bad', name: 'A', order: 1, roles: [role('coder')] }],
  });
  assert.strictEqual(badId.ok, false);
  assert.ok(badId.errors.some(line => line.includes('rosters[0].id')), badId.errors.join('\n'));

  const dupRole = validate({
    default: 'a',
    rosters: [{ id: 'a', name: 'A', order: 1, roles: [role('coder'), role('coder')] }],
  });
  assert.strictEqual(dupRole.ok, false);
  assert.ok(dupRole.errors.some(line => line.includes('rosters[0].roles[1].name')), dupRole.errors.join('\n'));

  const noDefault = validate({ rosters: [{ id: 'a', name: 'A', order: 1, roles: [role('coder')] }] });
  assert.strictEqual(noDefault.ok, false);
  assert.ok(noDefault.errors.some(line => line.startsWith('default')), noDefault.errors.join('\n'));

  const badRole = validate({
    default: 'a',
    rosters: [{ id: 'a', name: 'A', order: 1, roles: [role('Coder')] }],
  });
  assert.strictEqual(badRole.ok, false);
  assert.ok(badRole.errors.some(line => line.includes('rosters[0].roles[0].name')), badRole.errors.join('\n'));

  // roster 名：含「:」与超 40 字符都不行
  const badName = validate({
    default: 'a',
    rosters: [{ id: 'a', name: 'A: B', order: 1, roles: [role('coder')] }],
  });
  assert.strictEqual(badName.ok, false);
  assert.ok(badName.errors.some(line => line.includes('rosters[0].name')), badName.errors.join('\n'));
  const longName = validate({
    default: 'a',
    rosters: [{ id: 'a', name: '长'.repeat(41), order: 1, roles: [role('coder')] }],
  });
  assert.strictEqual(longName.ok, false);
  assert.ok(longName.errors.some(line => line.includes('rosters[0].name')), longName.errors.join('\n'));

  // provider / model / reasoningEffort 进流式映射：只放行 /^[A-Za-z0-9._:/-]+$/
  const badScalar = validate({
    default: 'a',
    rosters: [{ id: 'a', name: 'A', order: 1, roles: [role('coder', { provider: 'open code', model: 'glm 5.3', reasoningEffort: 'very high' })] }],
  });
  assert.strictEqual(badScalar.ok, false);
  for (const key of ['provider', 'model', 'reasoningEffort']) {
    assert.ok(badScalar.errors.some(line => line.includes(`rosters[0].roles[0].${key}`)), badScalar.errors.join('\n'));
  }

  // R1：description 进 | 块标量，禁换行；description 禁 @@（防冒充占位符）
  const multilineDesc = validate({
    default: 'a',
    rosters: [{ id: 'a', name: 'A', order: 1, roles: [role('coder', { description: '多行\n描述' })] }],
  });
  assert.strictEqual(multilineDesc.ok, false);
  assert.ok(multilineDesc.errors.some(line => line.includes('rosters[0].roles[0].description')), multilineDesc.errors.join('\n'));

  const descPlaceholder = validate({
    default: 'a',
    rosters: [{ id: 'a', name: 'A', order: 1, roles: [role('coder', { description: '有 @@MODEL@@ 冒充' })] }],
  });
  assert.strictEqual(descPlaceholder.ok, false);
  assert.ok(descPlaceholder.errors.some(line => line.includes('rosters[0].roles[0].description')), descPlaceholder.errors.join('\n'));

  // R2：name 是裸标量，拒 YAML 保留词与数字形态（不区分大小写）
  for (const reserved of ['null', 'true', 'NO', 'On', '~', '1.5', '-3', '42']) {
    const v = validate({
      default: 'a',
      rosters: [{ id: 'a', name: reserved, order: 1, roles: [role('coder')] }],
    });
    assert.strictEqual(v.ok, false, `name「${reserved}」应被拒（YAML 保留词 / 数字强转）`);
    assert.ok(v.errors.some(line => line.includes('rosters[0].name')), v.errors.join('\n'));
  }

  // R6：其余校验路径
  const dupId = validate({
    default: 'a',
    rosters: [
      { id: 'a', name: 'A', order: 1, roles: [role('coder')] },
      { id: 'a', name: 'B', order: 2, roles: [role('coder')] },
    ],
  });
  assert.strictEqual(dupId.ok, false);
  assert.ok(dupId.errors.some(line => line.includes('rosters[1].id')), dupId.errors.join('\n'));

  const badWrites = validate({
    default: 'a',
    rosters: [{ id: 'a', name: 'A', order: 1, roles: [role('coder', { writes: 'yes' })] }],
  });
  assert.strictEqual(badWrites.ok, false);
  assert.ok(badWrites.errors.some(line => line.includes('rosters[0].roles[0].writes')), badWrites.errors.join('\n'));

  // 模型三字段整体可选：全空 = 该角色不预设模型，合法（槽里不渲染 agentOptions 行）
  const noModel = validate({
    default: 'a',
    rosters: [{ id: 'a', name: 'A', order: 1, roles: [role('coder', { provider: '', model: '', reasoningEffort: '' })] }],
  });
  assert.strictEqual(noModel.ok, true, noModel.errors.join('\n'));

  // provider 与 model 必须同时填写或同时留空：只填一边 → 两条错误各带 provider / model 路径
  const halfModel = validate({
    default: 'a',
    rosters: [{ id: 'a', name: 'A', order: 1, roles: [role('coder', { model: '' })] }],
  });
  assert.strictEqual(halfModel.ok, false);
  for (const key of ['provider', 'model']) {
    assert.ok(
      halfModel.errors.some(line => line.includes(`rosters[0].roles[0].${key}`) && line.includes('同时填写或同时留空')),
      halfModel.errors.join('\n'),
    );
  }

  // effort 只在 provider+model 都填了才有意义：两者全空而 effort 非空 → 错误带 effort 路径
  const effortOnly = validate({
    default: 'a',
    rosters: [{ id: 'a', name: 'A', order: 1, roles: [role('coder', { provider: '', model: '', reasoningEffort: 'high' })] }],
  });
  assert.strictEqual(effortOnly.ok, false);
  assert.ok(effortOnly.errors.some(line => line.includes('rosters[0].roles[0].reasoningEffort')), effortOnly.errors.join('\n'));

  const badOrder = validate({
    default: 'a',
    rosters: [{ id: 'a', name: 'A', order: 1.5, roles: [role('coder')] }],
  });
  assert.strictEqual(badOrder.ok, false);
  assert.ok(badOrder.errors.some(line => line.includes('rosters[0].order')), badOrder.errors.join('\n'));

  const mismatchDefault = validate({
    default: 'zz',
    rosters: [{ id: 'a', name: 'A', order: 1, roles: [role('coder')] }],
  });
  assert.strictEqual(mismatchDefault.ok, false);
  assert.ok(mismatchDefault.errors.some(line => line.startsWith('default')), mismatchDefault.errors.join('\n'));

  const lonely = validate({
    default: 'a',
    rosters: [{ id: 'a', name: 'A', order: 1, roles: [role('planner')] }],
  });
  assert.strictEqual(lonely.ok, true, '没有 coder/reviewer 只警告不算错误');
  assert.strictEqual(lonely.warnings.length, 1);

  // leadRules：每条一段 → 禁换行、禁 @@，错误带元素路径；非数组也拒；空数组 / false 合法（块不渲染）
  const badRules = validate({
    default: 'a',
    rosters: [{ id: 'a', name: 'A', order: 1, roles: [role('coder')], leadRules: ['ok', '多行\n规则', '冒充 @@ID@@'] }],
  });
  assert.strictEqual(badRules.ok, false);
  assert.ok(badRules.errors.some(line => line.includes('rosters[0].leadRules[1]')), badRules.errors.join('\n'));
  assert.ok(badRules.errors.some(line => line.includes('rosters[0].leadRules[2]')), badRules.errors.join('\n'));
  const notArrayRules = validate({
    default: 'a',
    rosters: [{ id: 'a', name: 'A', order: 1, roles: [role('coder')], leadRules: '一条' }],
  });
  assert.strictEqual(notArrayRules.ok, false);
  assert.ok(notArrayRules.errors.some(line => line.includes('rosters[0].leadRules:')), notArrayRules.errors.join('\n'));
  const badPlanMode = validate({
    default: 'a',
    rosters: [{ id: 'a', name: 'A', order: 1, roles: [role('coder')], planMode: 'yes' }],
  });
  assert.strictEqual(badPlanMode.ok, false);
  assert.ok(badPlanMode.errors.some(line => line.includes('rosters[0].planMode')), badPlanMode.errors.join('\n'));
  assert.strictEqual(
    validate({ default: 'a', rosters: [{ id: 'a', name: 'A', order: 1, roles: [role('coder')], leadRules: [], planMode: false }] }).ok,
    true,
    'leadRules:[] / planMode:false 合法（块不渲染）',
  );

  // childPreset：缺省 / 空串合法（= 子级继承父 preset）；给了就必须是合法 preset id，错误带 childPreset 路径
  const base = { id: 'a', name: 'A', order: 1, roles: [role('coder')] };
  assert.strictEqual(validate({ default: 'a', rosters: [{ ...base }] }).ok, true, '缺 childPreset 合法');
  assert.strictEqual(validate({ childPreset: '', default: 'a', rosters: [{ ...base }] }).ok, true, '空串 childPreset 合法');
  assert.strictEqual(validate({ childPreset: 'roster-child', default: 'a', rosters: [{ ...base }] }).ok, true, '合法 id 通过');
  for (const bad of ['Bad', 'Workbench', 'a b', '42', 42]) {
    const v = validate({ childPreset: bad, default: 'a', rosters: [{ ...base }] });
    assert.strictEqual(v.ok, false, `childPreset「${bad}」应被拒`);
    assert.ok(v.errors.some(line => line.startsWith('childPreset')), v.errors.join('\n'));
  }

  // presetId：缺省 = 'roster'（不写字段也合法）；给了必须是非空字符串且匹配 ID_RE
  const planBase = { id: 'a', name: 'A', order: 1, roles: [role('coder')] };
  assert.strictEqual(validate({ presetId: 'roster', default: 'a', rosters: [{ ...planBase }] }).ok, true, '合法 presetId 通过');
  for (const bad of ['Bad', 'a b', '42', 42, '', null]) {
    const v = validate({ presetId: bad, default: 'a', rosters: [{ ...planBase }] });
    assert.strictEqual(v.ok, false, `presetId「${String(bad)}」应被拒`);
    assert.ok(
      v.errors.some(line => line.startsWith('presetId') && line.includes('必须匹配')),
      v.errors.join('\n'),
    );
  }
  // presetId 不能等于非空 childPreset；不能用 DSH 内置模式 id
  const eqChild = validate({ presetId: 'roster-child', childPreset: 'roster-child', default: 'a', rosters: [{ ...planBase }] });
  assert.strictEqual(eqChild.ok, false);
  assert.ok(
    eqChild.errors.some(line => line.startsWith('presetId') && line.includes('不能等于 childPreset')),
    eqChild.errors.join('\n'),
  );
  for (const builtin of ['standard', 'chat', 'ptc', 'minimal', 'cordis']) {
    const v = validate({ presetId: builtin, default: 'a', rosters: [{ ...planBase }] });
    assert.strictEqual(v.ok, false, `presetId「${builtin}」是 DSH 内置模式 id，应被拒`);
    assert.ok(
      v.errors.some(line => line.startsWith('presetId') && line.includes('不能用 DSH 内置模式 id')),
      v.errors.join('\n'),
    );
  }
});

// (c) 两个 roster 各出一个 preset 块、按 rosters 顺序；{{model}} 原样保留；childPreset 空删行
group('(c) renderTemplate：只渲染生效方案、{{model}} 保留、writes 后缀、childPreset 空/缺省删行', () => {
  const two = {
    default: 'alpha',
    rosters: [
      { id: 'alpha', name: '模式甲', order: 1, roles: [role('coder', { writes: true, description: '写代码' })] },
      { id: 'beta', name: '模式乙', order: 2, roles: [role('reviewer')] },
    ],
  };
  const out = renderTemplate('@@PRESETS@@\n', two, skeletons);
  assert.ok(out.includes('- id: preset-roster'), 'preset id 固定为 presetId（缺省 roster）');
  assert.ok(out.includes('name: 模式甲') && out.includes('# dsh-roster:plan=alpha'), '只渲染 default 指向的生效方案 alpha（名称 + 标记）');
  assert.ok(!out.includes('dsh-roster:plan=beta'), '非生效方案 beta 不进生成物');
  assert.strictEqual(out.split('- id: preset-').length - 1, 1, '只生成一个 roster preset');
  assert.ok(out.includes('{{model}}'), 'persona 里的 {{model}} 必须原样保留');
  assert.ok(out.includes(' (writes files)'), 'writes: true 的角色行要追加 (writes files)');
  assert.ok(!out.includes('@@'), '不许残留占位符');
  const betaDefault = renderTemplate('@@PRESETS@@\n', { ...two, default: 'beta' }, skeletons);
  assert.ok(betaDefault.includes('name: 模式乙') && betaDefault.includes('# dsh-roster:plan=beta'), '切 default 到 beta → 渲染 beta 的内容');
  assert.ok(!betaDefault.includes('模式甲'), '旧生效方案的内容不再渲染');

  // childPreset 空 / 缺省 → 槽里没有 agentPreset 行（子级继承父 preset），占位行整行删除
  const one = { default: 'a', rosters: [{ id: 'a', name: 'A', order: 1, roles: [role('coder')] }] };
  const emptyChild = renderTemplate('@@PRESETS@@\n', { ...one, childPreset: '' }, skeletons);
  const absentChild = renderTemplate('@@PRESETS@@\n', one, skeletons);
  assert.ok(!emptyChild.includes('agentPreset'), 'childPreset 空串 → 不渲染 agentPreset 行');
  assert.ok(!absentChild.includes('agentPreset'), 'childPreset 缺省 → 不渲染 agentPreset 行');
  assert.ok(!emptyChild.includes('@@') && !absentChild.includes('@@'), '占位行要被整行删掉');
  const withChild = renderTemplate('@@PRESETS@@\n', { ...one, childPreset: 'my-child' }, skeletons);
  assert.strictEqual(withChild.split('agentPreset: my-child').length - 1, 1, 'childPreset 非空 → 每个槽一行 agentPreset');

  // 模型三字段全空 → 槽里没有 agentOptions 行、没有 # 注释行（note 字段已删）：modelSelection 行直接接骨架余下内容
  const noModelRole = { default: 'a', rosters: [{ id: 'a', name: 'A', order: 1, roles: [role('coder', { provider: '', model: '', reasoningEffort: '' })] }] };
  const noOptions = renderTemplate('@@PRESETS@@\n', noModelRole, skeletons);
  assert.ok(!noOptions.includes('agentOptions'), '模型三字段全空 → 不渲染 agentOptions 行');
  assert.ok(
    noOptions.includes('                  toolName: delegate_coder\n                  modelSelection: true\n              # 大扫除用'),
    noOptions,
  );

  // provider+model 填了、effort 留空 → agentOptions 恰为 { provider: X, model: Y }，不带 reasoningEffort
  const noEffortRole = { default: 'a', rosters: [{ id: 'a', name: 'A', order: 1, roles: [role('coder', { provider: 'glm', model: 'glm-5.4', reasoningEffort: '' })] }] };
  const noEffortOut = renderTemplate('@@PRESETS@@\n', noEffortRole, skeletons);
  assert.ok(
    noEffortOut.includes('                  modelSelection: true\n                  agentOptions: { provider: glm, model: glm-5.4 }\n'),
    noEffortOut,
  );
  assert.ok(!noEffortOut.includes('reasoningEffort'), 'effort 留空 → agentOptions 不带 reasoningEffort');

  // 参数错误：主段缺 @@PRESETS@@、骨架缺一项，都要抛
  assert.throws(() => renderTemplate('# 没有 PRESETS 占位符的主段\n', two, skeletons), /@@PRESETS@@/);
  assert.throws(() => renderTemplate('@@PRESETS@@\n@@PRESETS@@\n', two, skeletons), /只能包含一个 @@PRESETS@@/);
  assert.throws(() => renderTemplate('@@PRESETS@@\n', two, { preset: skeletons.preset }), /skeletons\.slot/);
  assert.throws(() => renderTemplate('@@PRESETS@@\n', two), /skeletons/);

  // planMode / leadRules 是方案级字段：只作用于当前生效方案
  const mixed = {
    default: 'alpha',
    rosters: [
      { id: 'alpha', name: '模式甲', order: 1, planMode: true, leadRules: ['只分给独立推理或写边界', '任务卡自带验收'], roles: [role('coder')] },
      { id: 'beta', name: '模式乙', order: 2, roles: [role('reviewer')] },
    ],
  };
  const mixedOut = renderTemplate('@@PRESETS@@\n', mixed, skeletons);
  assert.ok(mixedOut.includes('name: 模式甲') && mixedOut.includes('# dsh-roster:plan=alpha'), '生效方案 alpha 渲染');
  assert.ok(!mixedOut.includes('dsh-roster:plan=beta'), '非生效方案 beta 不渲染');
  assert.ok(mixedOut.includes('plan-mode'), '生效方案 planMode:true → 含 plan mode 组');
  assert.ok(mixedOut.includes('Rules:') && mixedOut.includes('1. 只分给独立推理或写边界'), 'leadRules 渲染成编号 Rules: 块');
  assert.ok(!/\n\n\n/.test(mixedOut), '块渲染与整块删除都不留连续空行');
  const betaMixedOut = renderTemplate('@@PRESETS@@\n', { ...mixed, default: 'beta' }, skeletons);
  assert.ok(betaMixedOut.includes('name: 模式乙') && betaMixedOut.includes('# dsh-roster:plan=beta'), '切 default 到 beta → 渲染 beta');
  assert.ok(!betaMixedOut.includes('模式甲'), '切到 beta 后 alpha 的内容不再渲染');
  assert.ok(!betaMixedOut.includes('plan-mode'), 'beta 未开 planMode → 无 plan mode 组');
  assert.ok(!betaMixedOut.includes('Rules:'), 'beta 无 leadRules → 无 Rules 块');

  // presetId 固定：preset id 不随生效方案变化，方案 id 只进 dsh-roster:plan= 标记
  const plans = {
    presetId: 'roster',
    default: 'b',
    rosters: [
      { id: 'a', name: '模式甲', order: 1, roles: [role('coder')] },
      { id: 'b', name: '模式乙', order: 2, roles: [role('reviewer')] },
    ],
  };
  const mainWithDefault = 'default: @@DEFAULT@@\n@@PRESETS@@\n';
  const plansOut = renderTemplate(mainWithDefault, plans, skeletons);
  assert.ok(plansOut.includes('- id: preset-roster'), 'preset id 用固定的 presetId，不是方案 id');
  assert.ok(plansOut.includes('      id: roster\n'), 'preset config.id 也是 presetId');
  assert.ok(plansOut.includes('name: 模式乙'), 'preset name 来自生效方案 b');
  assert.ok(plansOut.includes('default: roster'), 'registry default 指向固定的会话模式 id');
  assert.ok(plansOut.includes('# dsh-roster:plan=b'), '标记 dsh-roster:plan= 带当前方案 id');
  const plansOutA = renderTemplate(mainWithDefault, { ...plans, default: 'a' }, skeletons);
  assert.ok(plansOutA.includes('- id: preset-roster'), '切到方案 a 后 preset id 仍是 roster');
  assert.ok(plansOutA.includes('name: 模式甲'), '切到方案 a 后 name 换成方案 a 的');
  assert.ok(plansOutA.includes('# dsh-roster:plan=a'), '标记跟着生效方案变成 a');
  assert.ok(!plansOutA.includes('preset-a') && !plansOutA.includes('preset-b'), '方案 id 不生成 preset id');
});

// (d) checkSync 一致 / 漂移 + CLI：gen 原子写、--help 三子命令、--check 两方向、init 跳过/覆盖、emit-template 拒绝覆盖
group('(d) checkSync / CLI gen / --help / init skip+force / emit-template 覆盖拒绝', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'dsh-roster-selftest-'));
  try {
    const rosterPath = path.join(dir, 'roster.json');
    const templatePath = path.join(dir, 'cordis.template.yml');
    const patchPath = path.join(dir, 'cordis.patch.yml');
    writeFileSync(rosterPath, rosterText);
    writeFileSync(templatePath, mainText);
    const expected = renderTemplate(mainText, roster, skeletons);
    writeFileSync(patchPath, expected);
    assert.strictEqual(checkSync({ rosterPath, templatePath, patchPath }).ok, true);

    writeFileSync(patchPath, `${expected}# 人为漂移\n`);
    const drift = checkSync({ rosterPath, templatePath, patchPath });
    assert.strictEqual(drift.ok, false);
    assert.notStrictEqual(drift.expected, drift.actual);

    const cliOut = path.join(dir, 'out.yml');
    const stdout = execFileSync(
      process.execPath,
      [path.join(here, 'gen.mjs'), 'gen', '--roster', rosterPath, '--template', templatePath, '--out', cliOut],
      { encoding: 'utf8' },
    );
    assert.ok(stdout.includes('已生成'), stdout);
    assert.strictEqual(readFileSync(cliOut, 'utf8'), expected);
    assert.ok(!readdirSync(dir).some(name => name.includes('.tmp')), '原子写不留临时文件');

    // R3：不依赖 bin 链接证明 CLI 入口可跑；--help 列出三个子命令
    const help = execFileSync(process.execPath, [path.join(here, 'gen.mjs'), '--help'], { encoding: 'utf8' });
    for (const word of ['gen', 'init', 'emit-template', '用法']) {
      assert.ok(help.includes(word), `--help 要提到 ${word}：${help}`);
    }
    // 默认子命令：省略 gen 也一样
    const bare = execFileSync(
      process.execPath,
      [path.join(here, 'gen.mjs'), '--roster', rosterPath, '--template', templatePath, '--out', cliOut],
      { encoding: 'utf8' },
    );
    assert.ok(bare.includes('已生成'), bare);
    // R6：--check 一致时退出 0
    const okCheck = execFileSync(
      process.execPath,
      [path.join(here, 'gen.mjs'), 'gen', '--roster', rosterPath, '--template', templatePath, '--out', cliOut, '--check'],
      { encoding: 'utf8' },
    );
    assert.ok(okCheck.includes('一致'), okCheck);

    let status = 0;
    try {
      execFileSync(
        process.execPath,
        [path.join(here, 'gen.mjs'), 'gen', '--roster', rosterPath, '--template', templatePath, '--out', patchPath, '--check'],
        { encoding: 'utf8', stdio: 'pipe' },
      );
    } catch (err) {
      status = err.status;
    }
    assert.notStrictEqual(status, 0, '对漂移文件 --check 必须退出非 0');

    // init：空目录 → 三文件写入；再跑 → 全跳过；--force 把漂移文件覆盖回包内模板
    const fresh = path.join(dir, 'fresh');
    const r1 = initFiles({ dir: fresh });
    assert.deepStrictEqual(r1.skipped, [], '空目录没有跳过');
    assert.deepStrictEqual([...r1.written].sort(), ['child.yml', 'cordis.template.yml', 'roster.json'], '三文件全写');
    const seeded = JSON.parse(readFileSync(path.join(fresh, 'roster.json'), 'utf8'));
    assert.strictEqual(seeded.childPreset, '', 'seed roster 顶层带 childPreset: ""');
    assert.deepStrictEqual(seeded.rosters, seedRoster().rosters, 'roster.json 来自 seedRoster()');
    const tpl = readFileSync(path.join(fresh, 'cordis.template.yml'), 'utf8');
    assert.ok(tpl.includes('@@DEFAULT@@') && tpl.includes('@@PRESETS@@'), 'cordis.template.yml = templates/main.yml 副本');
    assert.strictEqual((tpl.match(/@@PRESETS@@/g) || []).length, 1, '主模板只写一个 @@PRESETS@@（注释里不能再写）');
    assert.ok(readFileSync(path.join(fresh, 'child.yml'), 'utf8').includes('id: preset-child'), 'child.yml = templates/child.yml 副本');
    const r2 = initFiles({ dir: fresh });
    assert.deepStrictEqual(r2.written, [], '已存在 → 不写');
    assert.deepStrictEqual([...r2.skipped].sort(), ['child.yml', 'cordis.template.yml', 'roster.json'], '已存在 → 全跳过');
    writeFileSync(path.join(fresh, 'cordis.template.yml'), '# 人为漂移\n');
    initFiles({ dir: fresh, force: true });
    assert.ok(readFileSync(path.join(fresh, 'cordis.template.yml'), 'utf8').includes('@@PRESETS@@'), '--force 覆盖回包内模板');

    // CLI init：已存在 → 打印已跳过
    const initOut = execFileSync(process.execPath, [path.join(here, 'gen.mjs'), 'init', '--dir', fresh], { encoding: 'utf8' });
    assert.ok(initOut.includes('已跳过'), initOut);

    // emit-template：目标已存在且无 --force → 拒绝且文件不动；新路径可写；CLI 同样退出非 0
    const guarded = path.join(fresh, 'cordis.template.yml');
    assert.throws(() => emitTemplate({ out: guarded }), /已存在/, '已存在且无 --force → 抛错');
    assert.ok(readFileSync(guarded, 'utf8').includes('@@PRESETS@@'), '拒绝时目标文件不动');
    const emitted = emitTemplate({ out: path.join(dir, 'emitted.yml') });
    assert.ok(readFileSync(emitted, 'utf8').includes('@@DEFAULT@@'), '新路径可写');
    let emitStatus = 0;
    try {
      execFileSync(process.execPath, [path.join(here, 'gen.mjs'), 'emit-template', '--out', guarded], { encoding: 'utf8', stdio: 'pipe' });
    } catch (err) {
      emitStatus = err.status;
    }
    assert.notStrictEqual(emitStatus, 0, 'CLI emit-template 对已存在目标退出非 0');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

if (failed) process.exitCode = 1;

// (f) Host 侧（index.js）：配置解析 / 状态 / 保存 / 预检 / 已应用 marker / 路由注册。
// 全程不触碰 applyRestart 与 /apply 路由 → 不产生任何子进程（对应 C2 卡的验收口径）。
async function hostGroup() {
  const dir = mkdtempSync(path.join(tmpdir(), 'dsh-roster-host-'));
  try {
    const rosterPath = path.join(dir, 'roster.json');
    const templatePath = path.join(dir, 'cordis.template.yml');
    const patchPath = path.join(dir, 'cordis.patch.yml');
    const markerPath = path.join(dir, 'applied.json');
    writeFileSync(rosterPath, rosterText);
    writeFileSync(templatePath, mainText);
    const cfg = { rosterPath, templatePath, patchPath, restartCommand: 'true', appliedMarkerPath: markerPath };
    const roster = JSON.parse(rosterText);

    // 1) resolveConfig：相对 profileDir 展开；绝对路径原样；缺省 marker 落系统临时目录
    const profileDir = path.join(dir, 'profile');
    mkdirSync(profileDir, { recursive: true });
    const rel = resolveConfig(
      { rosterPath: 'roster.json', templatePath: 'tpl.yml', patchPath: 'patch.yml', appliedMarkerPath: 'marker.json', restartCommand: 42 },
      profileDir,
    );
    assert.strictEqual(rel.rosterPath, path.join(profileDir, 'roster.json'), '相对路径按 profileDir 展开');
    assert.strictEqual(rel.templatePath, path.join(profileDir, 'tpl.yml'));
    assert.strictEqual(rel.patchPath, path.join(profileDir, 'patch.yml'));
    assert.strictEqual(rel.appliedMarkerPath, path.join(profileDir, 'marker.json'));
    assert.strictEqual(rel.restartCommand, undefined, '非字符串 restartCommand 落 undefined');
    const abs = resolveConfig({ rosterPath: '/x/roster.json', templatePath: '/x/t.yml', patchPath: '/x/p.yml' }, profileDir);
    assert.strictEqual(abs.rosterPath, '/x/roster.json', '绝对路径原样保留');
    assert.strictEqual(abs.appliedMarkerPath, path.join(tmpdir(), 'dsh-roster-applied.json'), 'appliedMarkerPath 缺省落系统临时目录');
    for (const bad of [undefined, null]) {
      const empty = resolveConfig(bad, profileDir);
      assert.strictEqual(empty.rosterPath, undefined, 'config 为 null/undefined 不抛');
      assert.deepStrictEqual(
        readState(empty),
        { configured: false, roster: null, childPreset: '', dirty: null, applied: null, appliedDefault: null },
        '三项缺任一 → configured:false / roster:null / childPreset:"" / dirty:null / appliedDefault:null',
      );
    }

    // 2) readState：干净 → dirty:false；patch 一字漂移 → true；坏 JSON → roster:null + dirty:true
    const generated = renderTemplate(mainText, roster, skeletons);
    writeFileSync(patchPath, generated);
    let state = readState(cfg);
    assert.strictEqual(state.configured, true);
    // applied：与启动快照比对——相同 true，保存后未重启 false，没有快照 null
    assert.strictEqual(state.applied, null, '没有启动快照 → applied:null');
    const { createHash } = await import('node:crypto');
    const loadedFp = createHash('sha256').update(generated).digest('hex');
    assert.strictEqual(readState(cfg, loadedFp).applied, true, 'patch 与启动快照相同 → applied:true');
    assert.strictEqual(readState(cfg, loadedFp).appliedDefault, null, '只有指纹没有快照文本 → appliedDefault:null');
    const loadedSnapshot = { fingerprint: loadedFp, text: generated };
    assert.strictEqual(
      readState(cfg, loadedSnapshot).appliedDefault,
      'roster',
      '快照带 dsh-roster:plan= 标记 → appliedDefault 是标记里的方案 id',
    );
    // 旧版生成物没有标记 → 回退到 agent-preset-registry 的 default；标记存在时优先于 default
    const legacyText = generated.replace('    # dsh-roster:plan=roster\n', '');
    assert.strictEqual(
      readState(cfg, { fingerprint: loadedFp, text: legacyText }).appliedDefault,
      'roster',
      '旧生成物无标记 → 回退 registry default',
    );
    const legacyOther = legacyText.replace('    default: roster\n', '    default: other\n');
    assert.strictEqual(
      readState(cfg, { fingerprint: loadedFp, text: legacyOther }).appliedDefault,
      'other',
      '旧生成物无标记 → 用 registry 的 default 行',
    );
    const markedOther = generated.replace('    # dsh-roster:plan=roster\n', '    # dsh-roster:plan=other-plan\n');
    assert.strictEqual(
      readState(cfg, { fingerprint: loadedFp, text: markedOther }).appliedDefault,
      'other-plan',
      '标记优先于 registry default',
    );
    writeFileSync(patchPath, `${generated}\n# 未应用的改动\n`);
    const afterEdit = readState(cfg, loadedFp);
    assert.strictEqual(afterEdit.applied, false, '保存了未应用的改动 → applied:false');
    assert.strictEqual(afterEdit.dirty, true, '同时 dirty:true');
    writeFileSync(patchPath, generated);
    assert.strictEqual(readState(cfg, loadedFp).applied, true, '还原后 applied:true');
    assert.strictEqual(state.dirty, false, '写出干净 patch 后 dirty:false');
    assert.ok(state.roster && state.roster.default === 'roster');
    writeFileSync(patchPath, generated.replace('roster-child', 'xoster-child'));
    assert.strictEqual(readState(cfg).dirty, true, 'patch 改一字后 dirty:true');
    writeFileSync(rosterPath, '{ broken json');
    state = readState(cfg);
    assert.strictEqual(state.roster, null, 'roster.json 写坏 → roster:null');
    assert.strictEqual(state.dirty, true, 'roster.json 写坏 → dirty:true');

    // 3) saveRoster：写两文件、changed 语义、非法不改、模板缺失两文件都不动（generate 先于任何写入）
    const r1 = await saveRoster(cfg, roster);
    assert.strictEqual(r1.ok, true, r1.errors && r1.errors.join('\n'));
    assert.strictEqual(r1.changed, true, '首次保存 changed:true（此前 patch 漂移）');
    assert.strictEqual(readFileSync(rosterPath, 'utf8'), `${JSON.stringify(roster, null, 2)}\n`, 'roster.json 2 空格缩进带结尾换行');
    assert.strictEqual(readFileSync(patchPath, 'utf8'), generated, 'patch 等于 generate() 结果');
    const r2 = await saveRoster(cfg, roster);
    assert.strictEqual(r2.ok, true);
    assert.strictEqual(r2.changed, false, '再保存同一份 changed:false');

    const before = {
      roster: readFileSync(rosterPath),
      patch: readFileSync(patchPath),
      rosterM: statSync(rosterPath).mtimeMs,
      patchM: statSync(patchPath).mtimeMs,
    };
    const badRoster = { ...roster, rosters: [{ ...roster.rosters[0], id: 'Bad' }] };
    const r3 = await saveRoster(cfg, badRoster);
    assert.strictEqual(r3.ok, false);
    assert.ok(r3.errors.some(line => line.includes('rosters[0].id')), r3.errors.join('\n'));
    assert.ok(before.roster.equals(readFileSync(rosterPath)), '非法 roster → roster.json 内容不变');
    assert.ok(before.patch.equals(readFileSync(patchPath)), '非法 roster → patch 内容不变');
    assert.strictEqual(statSync(rosterPath).mtimeMs, before.rosterM, '非法 roster → roster.json mtime 不变');
    assert.strictEqual(statSync(patchPath).mtimeMs, before.patchM, '非法 roster → patch mtime 不变');

    const roster2 = { ...roster, rosters: [{ ...roster.rosters[0], order: 7 }] };
    const missingTemplate = { ...cfg, templatePath: path.join(dir, 'no-such-template.yml') };
    const beforeMissing = {
      roster: readFileSync(rosterPath),
      patch: readFileSync(patchPath),
      rosterM: statSync(rosterPath).mtimeMs,
      patchM: statSync(patchPath).mtimeMs,
    };
    await assert.rejects(
      saveRoster(missingTemplate, roster2),
      err => err.message.includes('no-such-template.yml'),
      '模板缺失时 reject，错误含模板路径',
    );
    assert.ok(beforeMissing.roster.equals(readFileSync(rosterPath)), '模板缺失 → roster.json 内容不变（无半写）');
    assert.ok(beforeMissing.patch.equals(readFileSync(patchPath)), '模板缺失 → patch 内容不变');
    assert.strictEqual(statSync(rosterPath).mtimeMs, beforeMissing.rosterM, '模板缺失 → roster.json mtime 不变');
    assert.strictEqual(statSync(patchPath).mtimeMs, beforeMissing.patchM, '模板缺失 → patch mtime 不变');
    const afterMissing = await saveRoster(cfg, roster);
    assert.strictEqual(afterMissing.ok, true, '模板恢复后同一份 roster 可再保存');
    assert.strictEqual(afterMissing.changed, false, '模板缺失失败后状态仍干净，再保存 changed:false');

    // 4) preflight：dirty / 无 restartCommand / 干净放行；sessions、subagents 恒 null
    //    显式制造漂移：patch 写成 roster2 的产物，与磁盘上的 roster 不一致
    writeFileSync(patchPath, renderTemplate(mainText, roster2, skeletons));
    const dirtyGate = preflight(cfg);
    assert.strictEqual(dirtyGate.ok, false, 'roster 与 patch 漂移 → 预检不过');
    assert.ok(dirtyGate.errors.some(line => line.includes('先保存')), dirtyGate.errors.join('\n'));
    const unreadableGate = preflight({ ...cfg, templatePath: path.join(dir, 'no-such-template.yml') });
    assert.strictEqual(unreadableGate.ok, false, '模板读不出 → 预检不过');
    assert.ok(unreadableGate.errors.some(line => line.includes('读不出来') && line.includes('no-such-template.yml')), unreadableGate.errors.join('\n'));
    writeFileSync(patchPath, renderTemplate(mainText, roster, skeletons));
    const noRestart = preflight({ ...cfg, restartCommand: undefined });
    assert.strictEqual(noRestart.ok, false);
    assert.ok(noRestart.errors.some(line => line.includes('restartCommand')), noRestart.errors.join('\n'));
    assert.strictEqual(noRestart.hasRestartCommand, false);
    const gate = preflight(cfg);
    assert.strictEqual(gate.ok, true);
    assert.deepStrictEqual(gate.errors, []);
    assert.strictEqual(gate.sessions, null, 'sessions 目前为 null');
    assert.strictEqual(gate.subagents, null, 'subagents 目前为 null');
    assert.strictEqual(gate.hasRestartCommand, true);

    // 5) consumeApplied：写 marker → 数字 → 读走即删 → null；不存在 → null 不抛
    writeFileSync(markerPath, `${JSON.stringify({ at: 1700000000000 })}\n`);
    assert.strictEqual(consumeApplied(cfg), 1700000000000, 'marker 内容返回数字时间戳');
    assert.strictEqual(existsSync(markerPath), false, '读完即删');
    assert.strictEqual(consumeApplied(cfg), null, '再读为 null');
    assert.strictEqual(consumeApplied({ appliedMarkerPath: path.join(dir, 'no-such-marker.json') }), null, 'marker 不存在 → null 不抛');

    // 6) registerRoutes：假 ctx 收集注册；假 req/res/peer 走 403 / 405 / 200 三条分支
    const registered = [];
    const ctx = {
      effect: fn => fn(),
      webServer: { register: route => { registered.push(route); return () => {}; } },
      // 软依赖 agentPresets：两个可用 + 一个 broken，broken 的不进 presets
      get: name => (name === 'agentPresets'
        ? { list: async () => [{ id: 'standard' }, { id: 'roster-child' }, { id: 'bad', broken: 'x' }] }
        : undefined),
    };
    const loadedText = readFileSync(patchPath, 'utf8');
    registerRoutes(ctx, cfg, { fingerprint: createHash('sha256').update(loadedText).digest('hex'), text: loadedText });
    assert.strictEqual(registered.length, 7, '注册恰好 7 条路由');
    assert.deepStrictEqual(
      registered.map(route => route.path),
      ['/dsh-roster/read', '/dsh-roster/save', '/dsh-roster/init', '/dsh-roster/preflight', '/dsh-roster/apply', '/dsh-roster/seed', '/dsh-roster/consume-applied'],
      '路径集合正确',
    );
    assert.ok(registered.every(route => route.kind === 'exact' && route.auth === 'required' && typeof route.handler === 'function'), '全部 exact + auth required');

    const readRoute = registered.find(route => route.path === '/dsh-roster/read');
    const callRead = async (method, peer) => {
      const res = { headersSent: false, status: null, body: '' };
      res.writeHead = s => { res.status = s; res.headersSent = true; };
      res.end = b => { if (b !== undefined) res.body += b; };
      await readRoute.handler({ method, headers: {} }, res, peer);
      return res;
    };
    const forbidden = await callRead('POST', { principal: { kind: 'agent' } });
    assert.strictEqual(forbidden.status, 403, 'peer 非 owner → 403');
    assert.strictEqual(JSON.parse(forbidden.body).ok, false);
    const wrongMethod = await callRead('GET', { principal: { kind: 'owner' } });
    assert.strictEqual(wrongMethod.status, 405, 'owner + GET → 405');
    const okRead = await callRead('POST', { principal: { kind: 'owner' } });
    assert.strictEqual(okRead.status, 200, 'owner + POST /read → 200');
    const payload = JSON.parse(okRead.body);
    assert.strictEqual(payload.ok, true);
    assert.strictEqual(payload.configured, true, 'read 响应带 configured');
    assert.strictEqual(payload.dirty, false);
    assert.strictEqual(payload.applied, true, 'read 响应带 applied，与启动快照一致 → true');
    assert.strictEqual(payload.appliedDefault, 'roster', 'read 响应带 appliedDefault（生成物标记 dsh-roster:plan= 的方案 id）');
    assert.deepStrictEqual(payload.presets, ['standard', 'roster-child'], 'read 响应 presets 来自 agentPresets.list()，过滤 broken');
    assert.strictEqual(payload.childPreset, 'roster-child', 'read 响应带 childPreset（fixture roster 顶层值）');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

(async () => {
  try {
    await hostGroup();
    console.log('ok (f) Host 侧：resolveConfig / readState / saveRoster / preflight / consumeApplied / registerRoutes');
  } catch (err) {
    failed = true;
    console.error('not ok (f) Host 侧：resolveConfig / readState / saveRoster / preflight / consumeApplied / registerRoutes');
    console.error(err && err.stack ? err.stack : err);
  } finally {
    if (failed) process.exitCode = 1;
  }
})();

// (g) 空态示例 roster（seed.mjs）：深拷贝互不影响；模型三字段留空 = 不预设模型，示例可直接通过 validate；
// /read 响应带 seed 字段；/seed 路由 200
async function seedGroup() {
  const a = seedRoster();
  const b = seedRoster();
  assert.notStrictEqual(a, b, '两次 seedRoster() 返回不同对象');
  a.default = 'hacked';
  a.rosters[0].roles[0].name = 'hacked';
  assert.strictEqual(b.default, 'roster', '改一份拷贝不影响另一份');
  assert.strictEqual(b.rosters[0].roles[0].name, 'planner');
  assert.strictEqual(Object.isFrozen(SEED_ROSTER), true, 'SEED_ROSTER 浅冻结');
  assert.strictEqual(SEED_ROSTER.childPreset, '', 'SEED_ROSTER 顶层 childPreset: ""');
  assert.strictEqual(b.childPreset, '', 'seedRoster() 拷贝带 childPreset: ""');
  assert.strictEqual(b.rosters.length, 1);
  assert.strictEqual(b.rosters[0].roles.length, 5, '示例含 5 个角色');
  for (const role of b.rosters[0].roles) {
    assert.match(role.name, /^[a-z][a-z0-9_]*$/, `角色名「${role.name}」须合法`);
    assert.strictEqual(role.note, undefined, '示例角色不再有 note 字段');
    assert.strictEqual(role.provider, '', 'provider 留空');
    assert.strictEqual(role.model, '', 'model 留空');
    assert.strictEqual(role.reasoningEffort, '', 'reasoningEffort 留空');
  }
  const check = validate(b);
  assert.strictEqual(check.ok, true, check.errors.join('\n'));
  assert.deepStrictEqual(check.warnings, [], '示例含 reviewer 与 coder，无警告');

  const registered = [];
  const ctx = { effect: fn => fn(), webServer: { register: route => { registered.push(route); return () => {}; } } };
  registerRoutes(ctx, resolveConfig(null, tmpdir()));
  const call = async routePath => {
    const res = { headersSent: false, status: null, body: '' };
    res.writeHead = s => { res.status = s; res.headersSent = true; };
    res.end = body => { if (body !== undefined) res.body += body; };
    await registered.find(route => route.path === routePath).handler({ method: 'POST', headers: {} }, res, { principal: { kind: 'owner' } });
    return res;
  };
  const readRes = await call('/dsh-roster/read');
  assert.strictEqual(readRes.status, 200);
  const readBody = JSON.parse(readRes.body);
  assert.strictEqual(readBody.roster, null, '空态 roster:null');
  assert.strictEqual(readBody.seed.rosters[0].roles.length, 5, '/read 响应带 seed 字段');
  const seedRes = await call('/dsh-roster/seed');
  assert.strictEqual(seedRes.status, 200, '/seed 路由 200');
  assert.strictEqual(JSON.parse(seedRes.body).seed.rosters[0].roles.length, 5);
  assert.strictEqual(JSON.parse(seedRes.body).seed.childPreset, '', '/seed 响应的 seed 也带 childPreset: ""');
}

(async () => {
  try {
    await seedGroup();
    console.log('ok (g) 空态示例：seedRoster 深拷贝 / validate 通过 / read 带 seed / seed 路由');
  } catch (err) {
    failed = true;
    console.error('not ok (g) 空态示例：seedRoster 深拷贝 / validate 通过 / read 带 seed / seed 路由');
    console.error(err && err.stack ? err.stack : err);
  } finally {
    if (failed) process.exitCode = 1;
  }
})();

// (h) Host 配置缺省 + init 路由（C5）：templatePath / rosterPath 缺省到 patchPath 同目录；
// 相对 patchPath 按 profileDir 展开后同目录缺省跟着走；init 未配置 + 无 dir → 400、
// 给 dir 写三文件、再跑全跳过、force 覆盖、已配置时 dir 缺省同目录；readState.childPreset 三态。
async function hostConfigGroup() {
  const dir = mkdtempSync(path.join(tmpdir(), 'dsh-roster-host-cfg-'));
  try {
    const profileDir = path.join(dir, 'profile');
    mkdirSync(profileDir, { recursive: true });
    const appDir = path.join(dir, 'app');

    // 1) 只配 patchPath（绝对）：templatePath / rosterPath 缺省到同目录，appliedMarkerPath 缺省不变
    const patchPath = path.join(appDir, 'cordis.patch.yml');
    const cfg = resolveConfig({ patchPath }, profileDir);
    assert.strictEqual(cfg.patchPath, patchPath, 'patchPath 原样保留');
    assert.strictEqual(cfg.templatePath, path.join(appDir, 'cordis.template.yml'), 'templatePath 缺省 = patchPath 同目录的 cordis.template.yml');
    assert.strictEqual(cfg.rosterPath, path.join(appDir, 'roster.json'), 'rosterPath 缺省 = patchPath 同目录的 roster.json');
    assert.strictEqual(cfg.appliedMarkerPath, path.join(tmpdir(), 'dsh-roster-applied.json'), 'appliedMarkerPath 缺省不变');
    assert.strictEqual(readState(cfg).configured, true, '只配 patchPath，两个缺省补齐后 configured:true');

    // 2) 相对 patchPath 先按 profileDir 展开，同目录缺省跟着走；显式路径覆盖缺省；无 patchPath 则无缺省
    const relPatch = path.join(profileDir, 'app', 'cordis.patch.yml');
    const rel = resolveConfig({ patchPath: path.join('app', 'cordis.patch.yml') }, profileDir);
    assert.strictEqual(rel.patchPath, relPatch, '相对 patchPath 按 profileDir 展开');
    assert.strictEqual(rel.templatePath, path.join(profileDir, 'app', 'cordis.template.yml'), 'templatePath 缺省跟随展开后的 patchPath');
    assert.strictEqual(rel.rosterPath, path.join(profileDir, 'app', 'roster.json'), 'rosterPath 缺省跟随展开后的 patchPath');
    const explicit = resolveConfig(
      { patchPath, rosterPath: path.join(dir, 'r.json'), templatePath: 'tpl.yml' },
      profileDir,
    );
    assert.strictEqual(explicit.rosterPath, path.join(dir, 'r.json'), '显式 rosterPath 覆盖同目录缺省');
    assert.strictEqual(explicit.templatePath, path.join(profileDir, 'tpl.yml'), '显式相对 templatePath 仍按 profileDir 展开');
    const none = resolveConfig({}, profileDir);
    assert.strictEqual(none.patchPath, undefined, 'patchPath 无缺省，仍必配');
    assert.strictEqual(none.rosterPath, undefined, '无 patchPath → rosterPath 缺省不生效');
    assert.strictEqual(none.templatePath, undefined, '无 patchPath → templatePath 缺省不生效');

    // 3) readState.childPreset：roster 有值 → 原样；seed（空串）/ 缺字段 / roster:null / 未配置 → ''
    mkdirSync(appDir, { recursive: true });
    writeFileSync(cfg.templatePath, mainText);
    writeFileSync(patchPath, renderTemplate(mainText, roster, skeletons));
    writeFileSync(cfg.rosterPath, rosterText);
    assert.strictEqual(readState(cfg).childPreset, 'roster-child', 'roster 顶层 childPreset 原样带出');
    writeFileSync(cfg.rosterPath, JSON.stringify(seedRoster()));
    assert.strictEqual(readState(cfg).childPreset, '', 'seed roster 的 childPreset 是 ""');
    writeFileSync(cfg.rosterPath, JSON.stringify({ default: 'a', rosters: [] }));
    assert.strictEqual(readState(cfg).childPreset, '', 'roster 缺 childPreset 字段 → ""');
    writeFileSync(cfg.rosterPath, '{ broken json');
    const broken = readState(cfg);
    assert.strictEqual(broken.roster, null, 'roster.json 坏 → roster:null');
    assert.strictEqual(broken.childPreset, '', 'roster:null → childPreset:""');
    assert.strictEqual(readState(none).childPreset, '', '未配置 → childPreset:""');

    // 4) init 路由：未配置 + 无 dir → 400；有 dir → 写三文件；再跑全跳过；force 覆盖
    const registered = [];
    registerRoutes(
      { effect: fn => fn(), webServer: { register: route => { registered.push(route); return () => {}; } } },
      none,
    );
    const callInit = async body => {
      const res = { headersSent: false, status: null, body: '' };
      res.writeHead = s => { res.status = s; res.headersSent = true; };
      res.end = chunk => { if (chunk !== undefined) res.body += chunk; };
      const req = Object.assign(body === undefined ? [] : [Buffer.from(JSON.stringify(body))], { method: 'POST', headers: {} });
      await registered.find(route => route.path === '/dsh-roster/init').handler(req, res, { principal: { kind: 'owner' } });
      return res;
    };
    const missingDir = await callInit();
    assert.strictEqual(missingDir.status, 400, '未配置且 body 无 dir → 400');
    assert.strictEqual(JSON.parse(missingDir.body).ok, false, '400 带 ok:false');
    assert.ok(isNonEmptyStringLike(JSON.parse(missingDir.body).error), '400 带 error 文本');

    const fresh = path.join(dir, 'fresh');
    const first = await callInit({ dir: fresh });
    assert.strictEqual(first.status, 200, '给 dir → 200');
    const firstBody = JSON.parse(first.body);
    assert.strictEqual(firstBody.ok, true, 'init 成功 ok:true');
    assert.deepStrictEqual([...firstBody.written].sort(), ['child.yml', 'cordis.template.yml', 'roster.json'], 'init 写三个文件');
    assert.deepStrictEqual(firstBody.skipped, [], '空目录没有跳过');
    assert.strictEqual(JSON.parse(readFileSync(path.join(fresh, 'roster.json'), 'utf8')).childPreset, '', 'init 写出的 roster.json 带 childPreset: ""');
    const secondBody = JSON.parse((await callInit({ dir: fresh })).body);
    assert.deepStrictEqual(secondBody.written, [], '第二次不写');
    assert.deepStrictEqual([...secondBody.skipped].sort(), ['child.yml', 'cordis.template.yml', 'roster.json'], '第二次全跳过');
    writeFileSync(path.join(fresh, 'cordis.template.yml'), '# 人为漂移\n');
    const forcedBody = JSON.parse((await callInit({ dir: fresh, force: true })).body);
    assert.deepStrictEqual([...forcedBody.written].sort(), ['child.yml', 'cordis.template.yml', 'roster.json'], 'force 重写三文件');
    assert.deepStrictEqual(forcedBody.skipped, [], 'force 不跳过');
    assert.ok(readFileSync(path.join(fresh, 'cordis.template.yml'), 'utf8').includes('@@PRESETS@@'), 'force 后模板恢复为包内 main.yml');

    // 5) 已配置时 dir 缺省 = patchPath 同目录：appDir 已有 roster / 模板，child.yml 新写，两件跳过
    const registered2 = [];
    registerRoutes(
      { effect: fn => fn(), webServer: { register: route => { registered2.push(route); return () => {}; } } },
      cfg,
    );
    const res = { headersSent: false, status: null, body: '' };
    res.writeHead = s => { res.status = s; res.headersSent = true; };
    res.end = chunk => { if (chunk !== undefined) res.body += chunk; };
    await registered2.find(route => route.path === '/dsh-roster/init').handler(
      Object.assign([], { method: 'POST', headers: {} }),
      res,
      { principal: { kind: 'owner' } },
    );
    assert.strictEqual(res.status, 200);
    assert.deepStrictEqual(
      JSON.parse(res.body),
      // initFiles 按固定顺序返回：roster.json → cordis.template.yml → child.yml（written / skipped 同序）
      { ok: true, written: ['child.yml'], skipped: ['roster.json', 'cordis.template.yml'] },
      '已配置且无 dir → 缺省到 patchPath 同目录',
    );
    assert.ok(existsSync(path.join(appDir, 'child.yml')), 'child.yml 落在 patchPath 同目录');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** isNonEmptyString 的本地替身：(h) 内断言 error 文本用，不引 index.js 私有函数。 */
function isNonEmptyStringLike(value) {
  return typeof value === 'string' && value !== '';
}

(async () => {
  try {
    await hostConfigGroup();
    console.log('ok (h) Host 配置缺省 / init 路由 / readState.childPreset');
  } catch (err) {
    failed = true;
    console.error('not ok (h) Host 配置缺省 / init 路由 / readState.childPreset');
    console.error(err && err.stack ? err.stack : err);
  } finally {
    if (failed) process.exitCode = 1;
  }
})();
