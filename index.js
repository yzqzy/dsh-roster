// @yzqzy/dsh-roster Host 侧：把 roster 控制台的 HTTP 路由挂到宿主 webServer 上。
// 全部路由 POST + JSON，auth: 'required' 且只放行 owner peer；重启是 user-only 动作，
// 只由 /dsh-roster/apply 触发，绝不注册成 agent 工具。零第三方依赖，不导出 Config
// （本包引不起 @deepseek-ai/schemastery），配置在 resolveConfig 里手工校验。
// 传输层是宿主 webServer 的普通 HTTP 路由，不走 Typert remote。

import fs from 'node:fs';
import { createHash } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import process from 'node:process';
import { checkSync, generate, initFiles, validate } from './gen.mjs';
import { seedRoster } from './seed.mjs';

/** Cordis function-plugin 名。 */
export const name = 'dsh-roster';
/** 路由载体：宿主 webServer。 */
export const inject = ['webServer'];

const MAX_BODY_BYTES = 64 * 1024;
const DEFAULT_MARKER_PATH = path.join(os.tmpdir(), 'dsh-roster-applied.json');

function isNonEmptyString(value) {
  return typeof value === 'string' && value !== '';
}

/** patchPath 必配；templatePath / rosterPath 由 resolveConfig 缺省到 patchPath 同目录。三个齐了才算 configured。 */
function isConfigured(cfg) {
  return isNonEmptyString(cfg.rosterPath)
    && isNonEmptyString(cfg.templatePath)
    && isNonEmptyString(cfg.patchPath);
}

/**
 * 解析插件配置：字符串路径里的相对路径相对 profile 目录展开，绝对路径原样保留；
 * templatePath / rosterPath 缺省 = patchPath 同目录的 cordis.template.yml / roster.json
 * （patchPath 本身无缺省，仍是 configured 的必要条件）；appliedMarkerPath 缺省落到系统临时目录。
 * 非字符串一律当缺省。
 */
export function resolveConfig(config, profileDir) {
  const base = isNonEmptyString(profileDir) ? profileDir : process.cwd();
  const toPath = (value, fallback) => {
    if (!isNonEmptyString(value)) return fallback;
    return path.isAbsolute(value) ? value : path.resolve(base, value);
  };
  const patchPath = toPath(config?.patchPath);
  const siblingOfPatch = name => (isNonEmptyString(patchPath) ? path.join(path.dirname(patchPath), name) : undefined);
  return {
    rosterPath: toPath(config?.rosterPath, siblingOfPatch('roster.json')),
    templatePath: toPath(config?.templatePath, siblingOfPatch('cordis.template.yml')),
    patchPath,
    restartCommand: isNonEmptyString(config?.restartCommand) ? config.restartCommand : undefined,
    appliedMarkerPath: toPath(config?.appliedMarkerPath, DEFAULT_MARKER_PATH),
  };
}

/** 运行时 profile 目录：ctx.baseUrl 是配置目录的 file: URL（入口 context 继承）；拿不到退回 cwd。 */
function profileDirOf(ctx) {
  try {
    if (isNonEmptyString(ctx?.baseUrl) && ctx.baseUrl.startsWith('file:')) return fileURLToPath(ctx.baseUrl);
  } catch { /* 非法 file: URL → 退回 cwd */ }
  return process.cwd();
}

/** 同目录临时文件 + rename 的原子写（与 gen.mjs CLI 的写法一致；Windows 重试见内注释）。 */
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

function readTextOrNull(filePath) {
  try {
    return fs.readFileSync(filePath, 'utf8');
  } catch {
    return null;
  }
}

/**
 * checkSync 包一层：任何读失败（文件缺失、JSON 坏、模板坏）都按「不一致」处理，
 * 并把失败原因带出来，preflight 据此区分「不一致，先保存」与「读不出来，修文件」。
 */
function computeDirty(cfg) {
  try {
    return { dirty: !checkSync({ rosterPath: cfg.rosterPath, templatePath: cfg.templatePath, patchPath: cfg.patchPath }).ok, reason: null };
  } catch (err) {
    return { dirty: true, reason: String(err?.message ?? err) };
  }
}

/** patch 文本的 sha256 指纹；读不出 → null。 */
function fingerprintOfText(text) {
  return text === null ? null : createHash('sha256').update(text).digest('hex');
}

/**
 * 服务启动时加载的 patch 快照：apply() 在 Host 启动阶段跑，那一刻读到的 patch 文本就是
 * 服务真正加载的配置。指纹用于整份配置是否已应用；文本用于读出生成物标记
 * dsh-roster:plan= 里的方案 id（当前运行的方案）。
 */
function snapshotOf(cfg) {
  const text = isConfigured(cfg) ? readTextOrNull(cfg.patchPath) : null;
  return text === null ? null : { fingerprint: fingerprintOfText(text), text };
}

/** 从启动快照的 patch 里读 agent-preset-registry 的 default（旧生成物的回退读法）；找不到 → null。 */
function defaultOfPatch(text) {
  if (typeof text !== 'string') return null;
  const lines = text.split('\n');
  const at = lines.findIndex(line => /^\s*- id: agent-preset-registry\s*$/.test(line));
  if (at === -1) return null;
  const baseIndent = lines[at].match(/^\s*/)[0].length;
  for (let i = at + 1; i < lines.length; i += 1) {
    const line = lines[i];
    if (line.trim() === '') continue;
    if (line.match(/^\s*/)[0].length <= baseIndent) break;
    const match = /^\s*default:\s*([A-Za-z0-9._-]+)\s*$/.exec(line);
    if (match !== null) return match[1];
  }
  return null;
}

/**
 * 读当前运行的方案 id：优先匹配生成物标记 # dsh-roster:plan=<方案 id>（新版 gen 写在
 * preset 块头两条注释里）；旧版生成物没有标记，回退到 defaultOfPatch 读 registry 的 default。
 */
function appliedPlanOfPatch(text) {
  if (typeof text !== 'string') return null;
  const match = /#\s*dsh-roster:plan=([A-Za-z0-9._-]+)/.exec(text);
  return match !== null ? match[1] : defaultOfPatch(text);
}

/**
 * 读当前状态：未配置 → configured:false 且 roster / dirty / applied / appliedDefault 均为 null、childPreset:''。
 * roster.json 读不了 → roster:null、dirty:true。childPreset 取自解析出的 roster（字符串原样，
 * 缺失 / 非字符串 / roster 为 null 时为 ''）。
 * applied = 当前 patch 与服务启动时加载的那份逐字节相同；保存了未应用的改动后为 false。
 * appliedDefault = 启动快照里生成物标记 dsh-roster:plan= 的方案 id（当前运行的方案）；
 * 旧生成物无标记时回退到 agent-preset-registry 的 default；都读不出时为 null。
 */
export function readState(cfg, loaded = null) {
  if (!isConfigured(cfg)) {
    return { configured: false, roster: null, childPreset: '', dirty: null, applied: null, appliedDefault: null };
  }
  let roster = null;
  try {
    const parsed = JSON.parse(fs.readFileSync(cfg.rosterPath, 'utf8'));
    if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) roster = parsed;
  } catch { /* roster.json 缺失或坏 → 保持 null */ }
  const childPreset = typeof roster?.childPreset === 'string' ? roster.childPreset : '';
  const currentText = readTextOrNull(cfg.patchPath);
  const current = fingerprintOfText(currentText);
  // loaded 兼容两种形态：字符串（只有指纹）或 { fingerprint, text }（启动快照）；
  // 没有快照（直接调 readState 而未经 apply）或 patch 读不出 → 无法判定，给 null
  const loadedFp = typeof loaded === 'string' ? loaded
    : (loaded !== null && typeof loaded === 'object' && typeof loaded.fingerprint === 'string' ? loaded.fingerprint : null);
  const loadedText = loaded !== null && typeof loaded === 'object' && typeof loaded.text === 'string' ? loaded.text : null;
  const applied = loadedFp === null || current === null ? null : current === loadedFp;
  const appliedDefault = appliedPlanOfPatch(loadedText);
  return {
    configured: true,
    roster,
    childPreset,
    dirty: computeDirty(cfg).dirty,
    applied,
    appliedDefault,
  };
}

/**
 * 保存：先 validate（不过 → 返回 { ok:false, errors, warnings }，什么都不写）；
 * 通过 → 先用新 roster 的临时副本 generate（模板缺失 / 坏模板在这一步抛错，磁盘不动），
 * 成功后再按序原子写 roster.json（2 空格缩进 + 结尾换行）与 patch。
 * changed = 生成的 patch 文本与磁盘旧文本不同（磁盘读不到旧文本也算 changed）。
 * generate 先于任何写入，所以失败时不会出现「roster.json 已更新、patch 未动」的半写状态。
 */
export async function saveRoster(cfg, roster) {
  const { ok, errors, warnings } = validate(roster);
  if (!ok) return { ok: false, errors, warnings };
  const previous = readTextOrNull(cfg.patchPath);
  const rosterText = `${JSON.stringify(roster, null, 2)}\n`;
  const probeDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'dsh-roster-save-'));
  let generated;
  try {
    const probeRoster = path.join(probeDir, 'roster.json');
    await fs.promises.writeFile(probeRoster, rosterText, 'utf8');
    generated = await generate({ rosterPath: probeRoster, templatePath: cfg.templatePath });
  } finally {
    await fs.promises.rm(probeDir, { recursive: true, force: true });
  }
  await writeAtomic(cfg.rosterPath, rosterText);
  await writeAtomic(cfg.patchPath, generated);
  return { ok: true, changed: previous === null || generated !== previous, warnings };
}

/**
 * 应用前检查：产物与 roster.json 一致、restartCommand 已配置才放行。
 * sessions / subagents 尽力而为：没有找到可以安全注入的官方计数服务（把缺失服务写进
 * inject 会让插件加载失败，live 语义也未核实），一律返回 null，页面显示「未知」。
 */
export function preflight(cfg) {
  const configured = isConfigured(cfg);
  const errors = [];
  if (!configured) errors.push('未配置 rosterPath / templatePath / patchPath');
  const gate = configured ? computeDirty(cfg) : { dirty: null, reason: null };
  const dirty = gate.dirty;
  if (gate.reason) errors.push(`roster.json / 模板 / 产物读不出来：${gate.reason}`);
  else if (dirty) errors.push('产物与 roster.json 不一致，先保存');
  const hasRestartCommand = isNonEmptyString(cfg.restartCommand);
  if (!hasRestartCommand) errors.push('未配置 restartCommand');
  return { ok: errors.length === 0, dirty, errors, sessions: null, subagents: null, hasRestartCommand };
}

/**
 * 写已应用 marker，再拉起重启命令。spawn 必须 detached + shell:true + stdio:'ignore' + unref()：
 * 工作台的 stop 脚本按进程组整组杀（kill -TERM -- -<pid>），不脱离进程组重启命令会被一起杀掉。
 * marker 先于 spawn 落盘，重启后页面靠 /dsh-roster/consume-applied 读走它。全模块唯一的 spawn 点。
 */
export async function applyRestart(cfg) {
  await writeAtomic(cfg.appliedMarkerPath, `${JSON.stringify({ at: Date.now() })}\n`);
  const child = spawn(cfg.restartCommand, { shell: true, detached: true, stdio: 'ignore', windowsHide: true });
  child.unref();
  return { spawned: true };
}

/**
 * 当前 profile 里可用的 preset id（含内置 standard 等），给页面「子智能体模式」下拉用。
 * agentPresets 是软依赖：服务不在（极简 profile）或 list() 抛错 → 空数组，不影响加载。
 */
async function listPresetIds(ctx) {
  try {
    const presets = ctx?.get?.('agentPresets');
    const rows = await presets?.list?.();
    if (!Array.isArray(rows)) return [];
    return rows.filter(row => row && typeof row.id === 'string' && !row.broken).map(row => row.id);
  } catch {
    return [];
  }
}

/** 读走已应用 marker（读完即删）：没有 marker 或内容坏 → null。 */
export function consumeApplied(cfg) {
  let appliedAt = null;
  try {
    const parsed = JSON.parse(fs.readFileSync(cfg.appliedMarkerPath, 'utf8'));
    if (typeof parsed?.at === 'number') appliedAt = parsed.at;
  } catch { /* 没有 marker 或内容坏 → null */ }
  try {
    fs.unlinkSync(cfg.appliedMarkerPath);
  } catch { /* 文件本就不存在 */ }
  return appliedAt;
}

/** 统一 JSON 应答。 */
export function sendJson(res, status, body) {
  const text = JSON.stringify(body);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(text),
  });
  res.end(text);
}

/** 有界读 body 并 JSON.parse：空 body → {}；超限 / 不可读 / 非 JSON → { error }。 */
async function readJsonBody(req) {
  const chunks = [];
  let size = 0;
  try {
    for await (const chunk of req) {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) return { error: 'too-large' };
      chunks.push(chunk);
    }
  } catch {
    return { error: 'unreadable' };
  }
  const text = Buffer.concat(chunks).toString('utf8');
  if (text.trim() === '') return { value: {} };
  try {
    return { value: JSON.parse(text) };
  } catch {
    return { error: 'bad-json' };
  }
}

/**
 * 注册 7 条 exact POST 路由到 ctx.webServer（经 ctx.effect，随插件卸载自动摘除）。
 * 每条 handler：owner 检查 → 403；非 POST → 405；抛错 → 500 { ok:false, error }。
 * 路径 /api、/plugins 被宿主保留，这里统一用 /dsh-roster/ 前缀。
 */
export function registerRoutes(ctx, cfg, loaded = null) {
  const register = (routePath, handle) => ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    auth: 'required',
    path: routePath,
    handler: async (req, res, peer) => {
      if (peer?.principal.kind !== 'owner') {
        sendJson(res, 403, { ok: false, error: '需要 owner 身份' });
        return;
      }
      if (req.method !== 'POST') {
        sendJson(res, 405, { ok: false, error: `仅支持 POST，收到 ${String(req.method)}` });
        return;
      }
      try {
        await handle(req, res);
      } catch (err) {
        if (!res.headersSent) sendJson(res, 500, { ok: false, error: String(err?.message ?? err) });
        else res.end();
      }
    },
  }), `dsh-roster: POST ${routePath}`);

  register('/dsh-roster/read', async (req, res) => {
    sendJson(res, 200, {
      ok: true,
      ...readState(cfg, loaded),
      seed: seedRoster(),
      presets: await listPresetIds(ctx),
    });
  });

  register('/dsh-roster/save', async (req, res) => {
    if (!isConfigured(cfg)) {
      sendJson(res, 400, { ok: false, errors: ['未配置 rosterPath / templatePath / patchPath'], warnings: [] });
      return;
    }
    const essence = String(req.headers?.['content-type']).split(';', 1)[0]?.trim().toLowerCase();
    if (essence !== 'application/json') {
      sendJson(res, 415, { ok: false, error: 'content-type 必须是 application/json' });
      return;
    }
    const body = await readJsonBody(req);
    if (body.error !== undefined) {
      sendJson(res, body.error === 'too-large' ? 413 : 400, {
        ok: false,
        error: body.error === 'too-large' ? '请求体超过 64 KiB' : '请求体必须是合法 JSON',
      });
      return;
    }
    const result = await saveRoster(cfg, body.value?.roster);
    if (!result.ok) {
      sendJson(res, 400, { ok: false, errors: result.errors, warnings: result.warnings });
      return;
    }
    sendJson(res, 200, { ok: true, changed: result.changed, warnings: result.warnings });
  });

  // init：等价 CLI dsh-roster init（gen.mjs 的 initFiles）。未配置（无 patchPath）也能用，
  // 此时 body.dir 必填；已配置时 dir 缺省 = patchPath 同目录。空态页的「初始化文件」按钮走这里。
  register('/dsh-roster/init', async (req, res) => {
    const body = await readJsonBody(req);
    if (body.error !== undefined) {
      sendJson(res, body.error === 'too-large' ? 413 : 400, {
        ok: false,
        error: body.error === 'too-large' ? '请求体超过 64 KiB' : '请求体必须是合法 JSON',
      });
      return;
    }
    let dir = body.value?.dir;
    if (!isNonEmptyString(dir) && isNonEmptyString(cfg.patchPath)) dir = path.dirname(cfg.patchPath);
    if (!isNonEmptyString(dir)) {
      sendJson(res, 400, { ok: false, error: '未配置 patchPath 时 body.dir 必填：要初始化的应用目录' });
      return;
    }
    const { written, skipped } = initFiles({ dir, force: body.value?.force === true });
    sendJson(res, 200, { ok: true, written, skipped });
  });

  register('/dsh-roster/preflight', async (req, res) => {
    sendJson(res, 200, preflight(cfg));
  });

  register('/dsh-roster/apply', async (req, res) => {
    const gate = preflight(cfg);
    if (!gate.ok) {
      sendJson(res, 409, { ok: false, errors: gate.errors });
      return;
    }
    await applyRestart(cfg);
    sendJson(res, 200, { ok: true, restarting: true });
  });

  register('/dsh-roster/seed', async (req, res) => {
    sendJson(res, 200, { ok: true, seed: seedRoster() });
  });

  register('/dsh-roster/consume-applied', async (req, res) => {
    sendJson(res, 200, { ok: true, appliedAt: consumeApplied(cfg) });
  });
}

/** 插件入口：只做配置解析与路由注册，无其他副作用；模块顶层可安全 import。 */
export function apply(ctx, config) {
  const cfg = resolveConfig(config, profileDirOf(ctx));
  registerRoutes(ctx, cfg, snapshotOf(cfg));
}
