#!/usr/bin/env node
// @yzqzy/dsh-roster —— roster.json + 主段模板 → cordis.patch.yml（只做构建时生成）。
// 模板分两层：preset / slot 骨架是包内 templates/ 的固定文本（DSH preset 知识随包发布，
// 路径相对 gen.mjs 自身解析，不受 cwd 影响）；应用目录的 cordis.template.yml 只有主段
// （宿主配置 + @@PRESETS@@）。纯文本替换：@@NAME@@ 占位符；不解析 YAML，persona 里的
// {{model}} 等文本原样保留。零第三方依赖。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import process from 'node:process';
import { seedRoster } from './seed.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATES = path.join(HERE, 'templates');
const ID_RE = /^[a-z][a-z0-9-]*$/;
const ROLE_RE = /^[a-z][a-z0-9_]*$/;
const FLOW_SCALAR_RE = /^[A-Za-z0-9._:/-]+$/;
const YAML_UNSAFE_RE = /[:#{}[\]&*!|>'"%@`]/;
const YAML_RESERVED_RE = /^(?:null|true|false|yes|no|on|off|~)$/i;
const NUMBERISH_RE = /^[-+]?(\d+\.?\d*|\.\d+)$/;
// DSH 内置的 agent preset id：presetId 是生成的会话模式 id，不得撞这些名字。
const BUILTIN_PRESET_IDS = new Set(['standard', 'chat', 'ptc', 'minimal', 'cordis']);

/** roster 名进 name: / description: 裸标量：限长、禁 YAML 特殊标点、禁保留词与数字形态（防类型强转）。 */
function isSafeName(name) {
  return name.length <= 40
    && !YAML_UNSAFE_RE.test(name)
    && name === name.trim()
    && !name.startsWith('- ')
    && !name.startsWith('? ')
    && !YAML_RESERVED_RE.test(name)
    && !NUMBERISH_RE.test(name);
}

/** 把 @@KEY@@ 占位符整体替换为 vars[key]（字符串拆接，不做正则转义）。 */
function fill(text, vars) {
  for (const [key, value] of Object.entries(vars)) {
    text = text.split(`@@${key}@@`).join(value);
  }
  return text;
}

/**
 * 校验 roster，返回 { ok, errors, warnings }。
 * 错误信息带 JSON 路径（如 rosters[0].roles[2].name）；
 * 某 roster 没有 coder 或 reviewer 角色只记 warning，不算错误。
 */
export function validate(roster) {
  const errors = [];
  const warnings = [];
  if (!roster || typeof roster !== 'object' || Array.isArray(roster)) {
    errors.push('roster: 必须是对象');
    return { ok: false, errors, warnings };
  }
  // childPreset：所有 delegate_* 槽的 agentPreset（专用子级 preset 的 id）。
  // 空串 / 缺省 = 不渲染该行，子级继承父 preset；给了就必须是合法 preset id。
  if (roster.childPreset !== undefined && roster.childPreset !== ''
    && (typeof roster.childPreset !== 'string' || !ID_RE.test(roster.childPreset))) {
    errors.push(`childPreset: 必须匹配 /^[a-z][a-z0-9-]*$/，得到「${roster.childPreset}」`);
  }
  // presetId：生成的会话模式 id（可选顶层字段，缺省 'roster'，见 presetIdOf）。
  // 应用不同方案只换 preset 内容、不换 id，旧会话才不会因方案 id 消失而打不开。
  if (roster.presetId !== undefined
    && (typeof roster.presetId !== 'string' || roster.presetId === '' || !ID_RE.test(roster.presetId))) {
    errors.push(`presetId: 必须匹配 /^[a-z][a-z0-9-]*$/，得到「${String(roster.presetId)}」`);
  }
  const presetId = presetIdOf(roster);
  // 会话模式 id 不能与专用子级 preset 撞车，也不能占用 DSH 内置模式 id。
  if (roster.childPreset !== undefined && roster.childPreset !== '' && presetId === roster.childPreset) {
    errors.push(`presetId: 不能等于 childPreset「${roster.childPreset}」`);
  }
  if (BUILTIN_PRESET_IDS.has(presetId)) {
    errors.push(`presetId: 不能用 DSH 内置模式 id「${presetId}」`);
  }
  const rosters = roster.rosters;
  if (!Array.isArray(rosters) || rosters.length === 0) {
    errors.push('rosters: 必须是非空数组');
  } else {
    const ids = new Set();
    rosters.forEach((item, i) => {
      const at = `rosters[${i}]`;
      if (!item || typeof item !== 'object' || Array.isArray(item)) {
        errors.push(`${at}: 必须是对象`);
        return;
      }
      if (typeof item.id !== 'string' || item.id === '') {
        errors.push(`${at}.id: 必须是非空字符串`);
      } else if (!ID_RE.test(item.id)) {
        errors.push(`${at}.id: 必须匹配 /^[a-z][a-z0-9-]*$/，得到「${item.id}」`);
      } else if (ids.has(item.id)) {
        errors.push(`${at}.id: id「${item.id}」重复`);
      } else {
        ids.add(item.id);
      }
      if (typeof item.name !== 'string' || item.name === '') {
        errors.push(`${at}.name: 必须是非空字符串`);
      } else if (!isSafeName(item.name)) {
        errors.push(`${at}.name: 必须为 1–40 字符，不得含 YAML 特殊字符（: # { } [ ] & * ! | > ' " % @ 反引号），不得以空白开头结尾，不得以「- 」「? 」开头，不得是 null / true / false / yes / no / on / off / ~ 或纯数字`);
      }
      if (!Number.isInteger(item.order)) errors.push(`${at}.order: 必须是整数`);
      const roles = item.roles;
      if (!Array.isArray(roles) || roles.length === 0) {
        errors.push(`${at}.roles: 必须是非空数组`);
        return;
      }
      const names = new Set();
      roles.forEach((role, j) => {
        const roleAt = `${at}.roles[${j}]`;
        if (!role || typeof role !== 'object' || Array.isArray(role)) {
          errors.push(`${roleAt}: 必须是对象`);
          return;
        }
        if (typeof role.name !== 'string' || role.name === '') {
          errors.push(`${roleAt}.name: 必须是非空字符串`);
        } else if (!ROLE_RE.test(role.name)) {
          errors.push(`${roleAt}.name: 必须匹配 /^[a-z][a-z0-9_]*$/，得到「${role.name}」`);
        } else if (names.has(role.name)) {
          errors.push(`${roleAt}.name: 角色名「${role.name}」在本 roster 内重复`);
        } else {
          names.add(role.name);
        }
        if (typeof role.description !== 'string' || role.description === '') {
          errors.push(`${roleAt}.description: 必须是非空字符串`);
        }
        // provider / model / reasoningEffort 整体可选：三者全空 = 该角色不预设模型，
        // lead 每次调用经 modelSelection 现场挑，否则 Host 子级默认模型，再否则继承父会话模型
        const filled = key => role[key] !== undefined && role[key] !== '';
        for (const key of ['provider', 'model', 'reasoningEffort']) {
          const value = role[key];
          if (value === undefined || value === '') continue;
          if (typeof value !== 'string') errors.push(`${roleAt}.${key}: 必须是字符串或留空`);
        }
        // provider 与 model 必须同时填写或同时留空；effort 可留空，但两者全空时不得单独填 effort
        if (filled('provider') !== filled('model')) {
          errors.push(`${roleAt}.provider: provider 与 model 必须同时填写或同时留空`);
          errors.push(`${roleAt}.model: provider 与 model 必须同时填写或同时留空`);
        }
        if (filled('reasoningEffort') && !filled('provider') && !filled('model')) {
          errors.push(`${roleAt}.reasoningEffort: provider 与 model 留空时不得单独填写 reasoningEffort`);
        }
        // description 进 | 块标量：禁换行；禁 @@，防止用户内容冒充模板占位符
        if (typeof role.description === 'string') {
          if (/[\r\n]/.test(role.description)) errors.push(`${roleAt}.description: 不得包含换行（进 | 块标量）`);
          else if (role.description.includes('@@')) errors.push(`${roleAt}.description: 不得包含 @@（避免冒充模板占位符）`);
        }
        // provider / model / reasoningEffort 进 agentOptions 流式映射，非空时只放行安全标量字符
        for (const key of ['provider', 'model', 'reasoningEffort']) {
          if (typeof role[key] === 'string' && role[key] !== '' && !FLOW_SCALAR_RE.test(role[key])) {
            errors.push(`${roleAt}.${key}: 必须匹配 /^[A-Za-z0-9._:/-]+$/（进 agentOptions 流式映射）`);
          }
        }
        if (typeof role.writes !== 'boolean') errors.push(`${roleAt}.writes: 必须是布尔值`);
      });
      // leadRules：可选，每条一段（渲染成 persona 里编号的 Rules: 块）——禁换行、禁 @@，理由同 description
      if (item.leadRules !== undefined) {
        if (!Array.isArray(item.leadRules)) {
          errors.push(`${at}.leadRules: 必须是字符串数组`);
        } else {
          item.leadRules.forEach((rule, j) => {
            if (typeof rule !== 'string' || rule === '') errors.push(`${at}.leadRules[${j}]: 必须是非空字符串`);
            else if (/[\r\n]/.test(rule)) errors.push(`${at}.leadRules[${j}]: 不得包含换行（一条规则渲染成一行）`);
            else if (rule.includes('@@')) errors.push(`${at}.leadRules[${j}]: 不得包含 @@（避免冒充模板占位符）`);
          });
        }
      }
      // planMode：可选布尔（缺省 false）；给了就必须是布尔值
      if (item.planMode !== undefined && typeof item.planMode !== 'boolean') {
        errors.push(`${at}.planMode: 必须是布尔值`);
      }
      if (!names.has('coder') && !names.has('reviewer')) {
        warnings.push(`${at}（${item.id ?? '?'}）: 没有 coder 或 reviewer 角色`);
      }
    });
  }
  if (roster.default === undefined) {
    errors.push('default: 缺少 default，必须等于某个 rosters[].id');
  } else if (!Array.isArray(rosters) || !rosters.some(item => item && item.id === roster.default)) {
    errors.push(`default: 「${roster.default}」不匹配任何 rosters[].id`);
  }
  return { ok: errors.length === 0, errors, warnings };
}

/** 生成的会话模式 id：roster.presetId ?? 'roster'。方案 id 只是 roster.json 里的身份，不进 preset。 */
export function presetIdOf(roster) {
  return roster?.presetId ?? 'roster';
}

/** persona 角色行：`name = description`，writes 为 true 追加 ` (writes files)`，`; ` 连接。 */
function rolesLine(roles) {
  return roles
    .map(role => `${role.name} = ${role.description}${role.writes ? ' (writes files)' : ''}`)
    .join('; ');
}

/** 找占位行附近最近的非空行，取它的缩进（占位行要跟骨架同级缩进）。 */
function neighborIndent(lines, idx) {
  for (let i = idx - 1; i >= 0; i--) {
    const m = lines[i].match(/^[ \t]*\S/);
    if (m) return m[0].slice(0, -1);
  }
  for (let i = idx + 1; i < lines.length; i++) {
    const m = lines[i].match(/^[ \t]*\S/);
    if (m) return m[0].slice(0, -1);
  }
  return '';
}

/**
 * 独立成行的占位行（@@CHILD_PRESET@@ / @@AGENT_OPTIONS@@ / @@LEAD_RULES@@ / @@PLAN_MODE_GROUP@@ 共用）：
 * value 非空 → 原位换成 render(value, 骨架缩进)，render 返回最终文本，可多行（缩进由 render 自己带）；
 * 空 / 缺省 → 整行连同换行删掉，不留空行残迹。
 */
function dropLineIfEmpty(lines, token, value, render) {
  const idx = lines.findIndex(line => line.trim() === token);
  if (idx === -1) return lines;
  if (!value) return lines.toSpliced(idx, 1);
  return lines.toSpliced(idx, 1, ...render(value, neighborIndent(lines, idx)).split('\n'));
}

/** 角色的 agentOptions 流式映射：provider 与 model 都填了才有；effort 留空时不带。 */
function agentOptionsText(role) {
  const { provider, model, reasoningEffort } = role;
  if (!provider || !model) return '';
  return reasoningEffort
    ? `{ provider: ${provider}, model: ${model}, reasoningEffort: ${reasoningEffort} }`
    : `{ provider: ${provider}, model: ${model} }`;
}

/** 渲染一个角色的 slot。占位行最后处理：agentOptions 文本不经过 fill，杜绝二次替换。 */
function renderSlot(role, roster, slotSkeleton, childPreset) {
  const lines = dropLineIfEmpty(
    dropLineIfEmpty(
      fill(slotSkeleton, { ID: roster.id, ROLE: role.name }).split('\n'),
      '@@CHILD_PRESET@@',
      childPreset,
      (id, indent) => `${indent}agentPreset: ${id}`,
    ),
    '@@AGENT_OPTIONS@@',
    agentOptionsText(role),
    (options, indent) => `${indent}agentOptions: ${options}`,
  );
  return `${lines.join('\n')}\n`;
}

// plan mode 组：唯一逐字保留的长文案，原文取自 dsh-workbench 重构前的 cordis.patch.yml（c53c23a）。
// planMode 为 true 时原样铺进 preset（缩进是它自己的）；false / 缺省时整块不渲染。
const PLAN_MODE_GROUP = [
  "          - id: planning",
  "            name: cordis:group",
  "            group: true",
  "            isolate:",
  "              planMode: true",
  "            config:",
  "              - id: plan-mode",
  "                name: '@deepseek-ai/dsh-plan-mode'",
  "                config:",
  "                  section: |",
  "                    You are in plan mode. Stay in plan mode until the user approves your plan through exit_plan_mode or switches the session mode. Imperative language to implement changes means plan the implementation, not execute it. A user's conversational agreement — including an answer confirming something you asked — approves nothing and does not end plan mode; fold the confirmed decision into the plan and submit it through exit_plan_mode.",
  "",
  "                    Explore first. Use non-mutating reads, searches, static analysis, and checks to ground the plan in the actual repository. Do not edit or write files, change configuration, run formatters or code generation that rewrites tracked files, commit, or otherwise carry out the plan. Prefer existing functions and patterns over new machinery.",
  "",
  "                    The tool catalog stays the same across modes for request-cache stability. These plan-mode rules override any later tool description or guidance that suggests using mutation tools; those tools remain listed to keep the tool catalog unchanged. Do not use todo_write to track this planning phase: it tracks implementation after an approved plan, while the plan itself belongs in exit_plan_mode.",
  "",
  "                    Resolve discoverable facts by inspection. Use ask_user_question only for user-owned choices or material ambiguity that inspection cannot answer. Do not ask the user where code lives or how current behavior works when you can find it.",
  "",
  "                    Make the plan decision-complete: state the goal and success criteria; group implementation changes by subsystem; identify public API, schema, and data-flow changes; cover edge cases, failure modes, tests, acceptance criteria, and explicit assumptions. Keep it concise enough to review but detailed enough that another engineer could implement it without making design decisions.",
  "",
  "                    When ready, call exit_plan_mode with the complete plan markdown, starting with a # title. Make exit_plan_mode the only and final tool call in that assistant response: it presents the plan for approval, and implementation begins only in a later step after approval. Do not paste the final plan as a plain reply or ask \"should I proceed?\" through prose or ask_user_question. If review rejects it, incorporate the feedback and present again. If the review channel is unavailable or aborted, stay in plan mode and ask the user to switch modes manually; do not proceed with implementation.",
].join('\n');

/** 渲染一个 roster 的 preset 块；@@SLOTS@@ 原位替换为各角色 slot 顺次拼接。presetId 是固定的会话模式 id。 */
function renderPreset(roster, presetSkeleton, slotSkeleton, childPreset, presetId) {
  if (!presetSkeleton.includes('@@SLOTS@@')) {
    throw new Error('preset 骨架必须包含 @@SLOTS@@（独立成行）');
  }
  const roles = roster.roles;
  const text = fill(presetSkeleton, {
    ID: presetId,
    PLAN_ID: roster.id,
    NAME: roster.name,
    ORDER: String(roster.order),
    DESCRIPTION: `${roster.name}：精简工具集 + ${roles.length} 个按角色委派的 delegate_* + workflow；lead 拆任务、验收、合并`,
    ROLES_LINE: rolesLine(roles),
  });
  // 行级占位符：@@LEAD_RULES@@ / @@PLAN_MODE_GROUP@@ 都来自 roster 字段，
  // 空块（leadRules 空 / 缺省，planMode 非 true）整行删除，不留空行残迹
  const leadRules = Array.isArray(roster.leadRules) && roster.leadRules.length > 0 ? roster.leadRules : '';
  const slots = roles.map(role => renderSlot(role, roster, slotSkeleton, childPreset)).join('');
  const lines = dropLineIfEmpty(
    dropLineIfEmpty(
      text.split('\n'),
      '@@PLAN_MODE_GROUP@@',
      roster.planMode === true ? PLAN_MODE_GROUP : '',
      planGroup => planGroup,
    ),
    '@@LEAD_RULES@@',
    leadRules,
    (rulesList, indent) => ['', `${indent}Rules:`, ...rulesList.map((rule, i) => `${indent}${i + 1}. ${rule}`)].join('\n'),
  );
  // @@SLOTS@@ 独立成行：在骨架中间时连同它后面的换行一起替换；
  // 在骨架末行时 slot 自带的换行就是块的收尾，不再叠加，块恒以恰好一个换行结尾
  const out = lines.join('\n').split('@@SLOTS@@\n').join(slots).split('@@SLOTS@@').join(slots);
  if (out.endsWith('\n')) return out;
  return `${out}\n`;
}

/**
 * 用 roster 渲染主段文本，返回生成的 patch 文本。
 * mainText 可用 @@DEFAULT@@（= 生成的会话模式 id，presetIdOf(roster)，固定不随方案变化）、
 * @@PLAN_ID@@（= 当前生效方案 roster.default 的 id）和 @@PRESETS@@（= 生效方案那一个 preset 块）；
 * 其余方案留在 roster.json 里作为可切换的备选配置，不生成会话模式。
 * skeletons = { preset, slot }（包内骨架的原文，见 loadSkeletons）。
 * roster 非法时抛错，错误信息为全部校验错误行。
 */
export function renderTemplate(mainText, roster, skeletons) {
  const { ok, errors } = validate(roster);
  if (!ok) throw new Error(['roster 校验失败：', ...errors].join('\n'));
  const preset = skeletons && skeletons.preset;
  const slot = skeletons && skeletons.slot;
  if (typeof preset !== 'string' || preset === '') throw new Error('skeletons.preset 必须是非空字符串（包内 templates/preset.yml，见 loadSkeletons()）');
  if (typeof slot !== 'string' || slot === '') throw new Error('skeletons.slot 必须是非空字符串（包内 templates/slot.yml，见 loadSkeletons()）');
  const presetMarkers = mainText.split('@@PRESETS@@').length - 1;
  if (presetMarkers === 0) throw new Error('主模板必须包含 @@PRESETS@@');
  if (presetMarkers > 1) throw new Error('主模板只能包含一个 @@PRESETS@@（注释里写了也会被替换成整块 preset）');
  // childPreset 是 roster.json 顶层字段，下传给生效方案的每个 slot
  const childPreset = roster.childPreset;
  const active = roster.rosters.find(item => item.id === roster.default);
  if (active === undefined) throw new Error(`default「${roster.default}」不匹配任何 rosters[].id`);
  const presets = renderPreset(active, preset, slot, childPreset, presetIdOf(roster));
  let head = fill(mainText, { DEFAULT: presetIdOf(roster), PLAN_ID: active.id }).split('@@PRESETS@@').join(presets);
  if (head !== '' && !head.endsWith('\n')) head += '\n';
  return head;
}

/** 读包内骨架并归一化末尾换行（渲染器自己补）：{ preset, slot }。 */
export function loadSkeletons() {
  const read = name => fs.readFileSync(path.join(TEMPLATES, name), 'utf8').replace(/\r?\n$/, '');
  return { preset: read('preset.yml'), slot: read('slot.yml') };
}

/** 读包内模板（main.yml / child.yml）原文：init / emit-template 用。 */
function readPackageTemplate(name) {
  return fs.readFileSync(path.join(TEMPLATES, name), 'utf8');
}

function parseRosterText(text, rosterPath) {
  try {
    return JSON.parse(text);
  } catch (err) {
    throw new Error(`roster JSON 解析失败（${rosterPath}）：${err.message}`);
  }
}

/** 读 roster + 主段模板（骨架固定来自包内 templates/）并渲染，返回 Promise<string>。 */
export async function generate({ rosterPath, templatePath }) {
  const [rosterText, templateText] = await Promise.all([
    fs.promises.readFile(rosterPath, 'utf8'),
    fs.promises.readFile(templatePath, 'utf8'),
  ]);
  return renderTemplate(templateText, parseRosterText(rosterText, rosterPath), loadSkeletons());
}

/** 同步核对：patchPath 处的文件是否等于按 roster + 主段模板重新生成的文本。 */
export function checkSync({ rosterPath, templatePath, patchPath }) {
  const roster = parseRosterText(fs.readFileSync(rosterPath, 'utf8'), rosterPath);
  const templateText = fs.readFileSync(templatePath, 'utf8');
  const expected = renderTemplate(templateText, roster, loadSkeletons());
  const actual = fs.readFileSync(patchPath, 'utf8');
  return { ok: expected === actual, expected, actual };
}

/**
 * init：给全新 bundle 写应用目录文件。roster.json 用 seed.mjs 的示例 + childPreset: ""；
 * cordis.template.yml / child.yml 是包内 templates/main.yml / child.yml 的副本。
 * 已存在的文件跳过（--force 覆盖），返回 { written, skipped }（相对 dir 的文件名；
 * C5 的 POST /dsh-roster/init 与本函数同一返回）。
 */
export function initFiles({ dir = '.', force = false } = {}) {
  const root = path.resolve(dir);
  const entries = [
    { name: 'roster.json', content: `${JSON.stringify({ ...seedRoster(), childPreset: '' }, null, 2)}\n` },
    { name: 'cordis.template.yml', content: readPackageTemplate('main.yml') },
    { name: 'child.yml', content: readPackageTemplate('child.yml') },
  ];
  fs.mkdirSync(root, { recursive: true });
  const written = [];
  const skipped = [];
  for (const entry of entries) {
    const target = path.join(root, entry.name);
    if (!force && fs.existsSync(target)) {
      skipped.push(entry.name);
      continue;
    }
    fs.writeFileSync(target, entry.content, 'utf8');
    written.push(entry.name);
  }
  return { written, skipped };
}

/**
 * emit-template：把包内 templates/main.yml 复制到 --out（缺省 ./cordis.template.yml），
 * 与 init 的模板步等价——给已有 roster、还没有主段模板的用户。
 * 目标已存在且未给 --force 时抛错、不覆盖；成功返回目标绝对路径。
 */
export function emitTemplate({ out = 'cordis.template.yml', force = false } = {}) {
  const target = path.resolve(out);
  if (!force && fs.existsSync(target)) {
    throw new Error(`${target} 已存在；加 --force 覆盖，或用 --out 另存`);
  }
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, readPackageTemplate('main.yml'), 'utf8');
  return target;
}

// ---- CLI：dsh-roster gen | init | emit-template（gen 是默认子命令，可省略） ----

function usage() {
  return [
    '用法：dsh-roster <子命令> [参数]（gen 是默认子命令，可省略）',
    '  gen [--roster <file>] [--template <file>] [--out <file>] [--check]',
    '      roster.json + 主段模板 → cordis.patch.yml（缺省 ./roster.json ./cordis.template.yml ./cordis.patch.yml）。',
    '      preset / slot 骨架来自包内 templates/（preset.yml + slot.yml），不可配置。',
    '  init [--dir <dir>] [--force]',
    '      全新 bundle 的起点：在 <dir>（缺省 .）写 roster.json（示例 + childPreset: ""）、',
    '      cordis.template.yml（templates/main.yml 副本）、child.yml（templates/child.yml 副本）；',
    '      已存在的文件跳过，--force 覆盖。',
    '  emit-template [--out <file>] [--force]',
    '      把 templates/main.yml 复制到 --out（缺省 ./cordis.template.yml）；',
    '      与 init 的模板步等价。已存在时拒绝覆盖，--force 放行。',
    '  --help  打印本说明',
  ].join('\n');
}

/** 解析 --flag 值对与布尔旗标；defaults 的字符串键收值，其余键是布尔旗标。 */
function parseFlags(argv, defaults) {
  const opts = { ...defaults };
  const valueKeys = Object.keys(defaults).filter(key => typeof defaults[key] === 'string');
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith('--')) throw new Error(`未知参数：${arg}`);
    const key = arg.slice(2);
    if (valueKeys.includes(key)) {
      i += 1;
      if (i >= argv.length) throw new Error(`参数 ${arg} 缺少值`);
      opts[key] = argv[i];
    } else if (key in defaults) {
      opts[key] = true;
    } else {
      throw new Error(`未知参数：${arg}`);
    }
  }
  return opts;
}

/** 首个不一致的行号（1 起）。 */
function firstDiffLine(expected, actual) {
  const a = expected.split('\n');
  const b = actual.split('\n');
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (a[i] !== b[i]) return i + 1;
  }
  return 1;
}

/** 同目录临时文件 + rename 的原子写（Windows 重试见内注释，与 index.js 的 writeAtomic 一致）。 */
async function writeAtomic(filePath, text) {
  const dir = path.dirname(filePath);
  await fs.promises.mkdir(dir, { recursive: true });
  const tmp = path.join(dir, `.${path.basename(filePath)}.${process.pid}.${Date.now()}.tmp`);
  await fs.promises.writeFile(tmp, text, 'utf8');
  // rename 失败一律清掉 tmp 再抛原错误，不在目录里留隐藏 .tmp；
  // Windows 上目标文件可能被 HMR / 杀软等短暂占用，rename 会抛 EPERM / EACCES / EBUSY：
  // 仅 win32 且为这些错误码时按 100ms 递增间隔重试（最多 5 次），仍保持 rename 原子写。
  try {
    if (process.platform === 'win32') {
      const RETRYABLE = new Set(['EPERM', 'EACCES', 'EBUSY']);
      for (let attempt = 0; ; attempt += 1) {
        try {
          await fs.promises.rename(tmp, filePath);
          return;
        } catch (err) {
          if (!RETRYABLE.has(err?.code) || attempt >= 5) throw err;
          await new Promise(resolve => setTimeout(resolve, 100 * (attempt + 1)));
        }
      }
    }
    await fs.promises.rename(tmp, filePath);
  } catch (err) {
    await fs.promises.rm(tmp, { force: true }).catch(() => {});
    throw err;
  }
}

async function genMain(opts) {
  if (!opts.check) {
    const text = await generate({ rosterPath: opts.roster, templatePath: opts.template });
    const out = path.resolve(opts.out);
    await writeAtomic(out, text);
    console.log(`${out} 已生成`);
    return;
  }
  const { ok, expected, actual } = checkSync({
    rosterPath: opts.roster,
    templatePath: opts.template,
    patchPath: opts.out,
  });
  if (ok) {
    console.log('一致');
    return;
  }
  console.log(`run gen：与 ${path.resolve(opts.out)} 不一致，首个差异在第 ${firstDiffLine(expected, actual)} 行`);
  process.exitCode = 1;
}

async function main() {
  const argv = process.argv.slice(2);
  if (argv.includes('--help') || argv.includes('-h')) {
    console.log(usage());
    return;
  }
  // 两种调用都收：dsh-roster gen --roster …（显式子命令）和 dsh-roster --roster …（默认 gen）
  const explicit = argv[0] === 'gen' || argv[0] === 'init' || argv[0] === 'emit-template';
  const sub = explicit ? argv[0] : 'gen';
  const rest = explicit ? argv.slice(1) : argv;
  try {
    if (sub === 'gen') {
      await genMain(parseFlags(rest, { roster: 'roster.json', template: 'cordis.template.yml', out: 'cordis.patch.yml', check: false }));
      return;
    }
    if (sub === 'init') {
      const opts = parseFlags(rest, { dir: '.', force: false });
      const { written, skipped } = initFiles(opts);
      if (written.length > 0) console.log(`已写入：${written.join('、')}（${path.resolve(opts.dir)}）`);
      if (skipped.length > 0) console.log(`已跳过（已存在，--force 覆盖）：${skipped.join('、')}`);
      return;
    }
    const opts = parseFlags(rest, { out: 'cordis.template.yml', force: false });
    console.log(`${emitTemplate(opts)} 已写入`);
  } catch (err) {
    for (const line of String(err.message).split('\n')) console.error(line);
    process.exitCode = 1;
  }
}

// 入口守卫按 realpath 比较：经 bin 符号链接 / shim / npx 调用时 argv[1] 可能是链接路径，
// import.meta.url 是真实路径，直接比字符串会不等 → CLI 静默无操作、exit 0。
const invokedPath = process.argv[1] ? fs.realpathSync(process.argv[1]) : null;
if (invokedPath !== null && import.meta.url === pathToFileURL(invokedPath).href) {
  main();
}
