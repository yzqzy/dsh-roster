// @yzqzy/dsh-roster —— 左侧「roster 控制台」页面（裸 JS + 宿主 React，零构建、零第三方依赖）。
// 通过 window.__ModuleLoader__.load 注册：sidebar.panellist 入口 + main(key=PAGE_ID) 主面板。
// 不 require 任何官方 UI 包；Button / Select / Modal / 表格行全部自绘；主题只用 --dsw-alias-* token。
// 词典内联自 locale/zh-CN.json、locale/en-US.json（selftest.client.mjs 校验两者逐字一致）；
// 重启是 user-only 动作：只有本页的「应用 → 确定重启」会 POST /dsh-roster/apply，绝不注册成 agent 工具。
window.__ModuleLoader__.load({
  id: '@yzqzy/dsh-roster',
  factory(require) {
    const React = require('react');
    const h = React.createElement;

    // ---- 词典（内容必须与 locale/*.json 完全一致，由 selftest.client.mjs 保证） ----
    // @roster-locale-zh-begin
    const ROSTER_ZH = {
      "panel": "角色编排",
      "status.loading": "加载中…",
      "status.unconfiguredTitle": "方案控制台未配置",
      "status.unconfiguredDesc": "在插件配置（Config）里补齐以下字段后刷新本页：",
      "status.configFields": "需要的配置字段",
      "status.configHint": "rosterPath 指向 roster.json，templatePath 指向补丁模板，patchPath 是 gen 生成的 cordis.patch.yml。",
      "status.paths": "配置字段",
      "status.lastSave": "上次保存",
      "dirty.true": "有未保存修改",
      "dirty.false": "无未保存修改",
      "roster.listTitle": "方案列表",
      "roster.new": "新建方案",
      "roster.copy": "复制",
      "roster.copySuffix": "副本",
      "roster.delete": "删除",
      "roster.empty": "尚无方案，点「新建方案」开始",
      "roster.emptyTitle": "还没有方案",
      "roster.emptyDesc": "从示例开始，给每个角色选模型后保存；或新建空白方案",
      "roster.fromSeed": "从示例创建",
      "roster.init": "初始化文件",
      "roster.initDone": "已写入：",
      "roster.tagApplied": "已应用",
      "roster.appliedHint": "当前运行的配置与磁盘一致",
      "roster.pendingChanges": "有改动待应用",
      "roster.pendingChangesHint": "当前运行的配置与磁盘不一致；应用并重启后生效",
      "roster.tagUnsaved": "未保存",
      "roster.tagRunningDefault": "生效中",
      "roster.runningDefaultHint": "当前运行的生效方案（唯一生成的会话模式）",
      "roster.tagPendingDefault": "待生效",
      "roster.pendingDefaultHint": "草稿中新选的生效方案，保存并应用后切换；其余方案只保存在 roster.json",
      "roster.defaultLabel": "生效方案",
      "roster.defaultHint": "只有生效方案会生成为会话模式；保存并应用后切换",
      "roster.setDefault": "设为生效",
      "roster.metaTitle": "基本信息",
      "roster.id": "id",
      "roster.idHint": "id 是 preset / slot 的标识，随时可修改；保存并应用后生效",
      "roster.name": "名称",
      "roster.order": "排序",
      "roster.planMode": "计划模式",
      "roster.planModeHint": "开启后可用计划模式（exit_plan_mode）",
      "roster.leadRules": "主 agent 规则",
      "roster.leadRulesHint": "每行一条；留空则只用包内默认的一句纪律",
      "roster.defaultName": "新方案",
      "child.label": "子智能体模式",
      "child.hint": "子智能体用哪个会话模式；留空 = 与主 agent 相同",
      "child.advanced": "高级",
      "child.sameAsMain": "与主 agent 相同",
      "roles.title": "角色",
      "roles.add": "添加角色",
      "roles.delete": "删除",
      "roles.colName": "name",
      "roles.colDescription": "description",
      "roles.colWrites": "writes",
      "roles.colProvider": "provider",
      "roles.colModel": "model",
      "roles.colEffort": "effort",
      "roles.modelPlaceholder": "不预设",
      "toolbar.save": "保存",
      "toolbar.saving": "保存中…",
      "toolbar.apply": "应用",
      "toolbar.applying": "应用中…",
      "save.saved": "已保存",
      "save.changedTrue": "生成物已更新",
      "save.changedFalse": "生成物无变化",
      "save.failed": "保存失败",
      "save.warnings": "警告",
      "error.network": "请求失败",
      "error.boundary": "页面出错",
      "error.reload": "重新加载",
      "catalog.fallback": "模型目录不可用，provider / model / effort 以文本输入",
      "apply.gateHint": "先保存，生成物一致后才能应用",
      "apply.upToDate": "已与运行配置一致，无需应用",
      "apply.unsavedHint": "有未保存修改：先点「保存」再应用",
      "apply.confirmTitle": "确认重启",
      "apply.summary": "本次写入内容",
      "apply.rosterCount": "方案数",
      "apply.roleUnit": "角色",
      "apply.sessions": "会话",
      "apply.subagents": "子 agent",
      "apply.unknown": "未知",
      "apply.interruptNotice": "主会话自动续跑；其他会话的子级与在跑的 shell 任务会被中断",
      "apply.cancel": "取消",
      "apply.confirm": "确定重启",
      "apply.restarting": "重启中…",
      "apply.timeout": "超时，请确认 DSH 宿主已重启后重试",
      "apply.retry": "重试",
      "apply.preflightFailed": "重启前检查未通过",
      "apply.appliedPrefix": "已应用",
      "confirm.deleteTitle": "删除方案",
      "confirm.deleteBody": "该方案及其角色将从草稿移除，保存后生效。",
      "confirm.ok": "删除",
      "confirm.cancel": "取消",
      "light.precheck": "本地预检"
    };
    // @roster-locale-zh-end
    // @roster-locale-en-begin
    const ROSTER_EN = {
      "panel": "Role orchestration",
      "status.loading": "Loading…",
      "status.unconfiguredTitle": "Plan console is not configured",
      "status.unconfiguredDesc": "Fill in the following Config fields of this plugin, then refresh this page:",
      "status.configFields": "Required config fields",
      "status.configHint": "rosterPath points to roster.json, templatePath to the patch template, and patchPath is the generated cordis.patch.yml.",
      "status.paths": "Config fields",
      "status.lastSave": "Last save",
      "dirty.true": "Unsaved changes",
      "dirty.false": "No unsaved changes",
      "roster.listTitle": "Plans",
      "roster.new": "New plan",
      "roster.copy": "Copy",
      "roster.copySuffix": "copy",
      "roster.delete": "Delete",
      "roster.empty": "No plans yet — click \"New plan\" to start",
      "roster.emptyTitle": "No plans yet",
      "roster.emptyDesc": "Start from the sample, pick a model for each role, then save; or create a blank plan",
      "roster.fromSeed": "Create from sample",
      "roster.init": "Initialize files",
      "roster.initDone": "Written: ",
      "roster.tagApplied": "Applied",
      "roster.appliedHint": "Running config matches disk",
      "roster.pendingChanges": "Changes pending apply",
      "roster.pendingChangesHint": "Running config differs from disk; apply and restart to activate",
      "roster.tagUnsaved": "Unsaved",
      "roster.tagRunningDefault": "Active",
      "roster.runningDefaultHint": "The active plan in the running config (the only generated session mode)",
      "roster.tagPendingDefault": "Pending",
      "roster.pendingDefaultHint": "Newly chosen active plan in the draft; switches after save + apply; other plans stay saved in roster.json",
      "roster.defaultLabel": "Active plan",
      "roster.defaultHint": "Only the active plan becomes a session mode; switching takes effect after save + apply",
      "roster.setDefault": "Make active",
      "roster.metaTitle": "Basics",
      "roster.id": "id",
      "roster.idHint": "The id identifies the preset / slots; you can change it at any time and it takes effect after save + apply",
      "roster.name": "Name",
      "roster.order": "Order",
      "roster.planMode": "Plan mode",
      "roster.planModeHint": "Enables plan mode (exit_plan_mode)",
      "roster.leadRules": "Lead rules",
      "roster.leadRulesHint": "One rule per line; empty = package default only",
      "roster.defaultName": "New plan",
      "child.label": "Sub-agent mode",
      "child.hint": "Which session mode sub-agents use; empty = same as the main agent",
      "child.advanced": "Advanced",
      "child.sameAsMain": "Same as the main agent",
      "roles.title": "Roles",
      "roles.add": "Add role",
      "roles.delete": "Delete",
      "roles.colName": "name",
      "roles.colDescription": "description",
      "roles.colWrites": "writes",
      "roles.colProvider": "provider",
      "roles.colModel": "model",
      "roles.colEffort": "effort",
      "roles.modelPlaceholder": "Not preset",
      "toolbar.save": "Save",
      "toolbar.saving": "Saving…",
      "toolbar.apply": "Apply",
      "toolbar.applying": "Applying…",
      "save.saved": "Saved",
      "save.changedTrue": "patch updated",
      "save.changedFalse": "patch unchanged",
      "save.failed": "Save failed",
      "save.warnings": "Warnings",
      "error.network": "Request failed",
      "error.boundary": "Something went wrong",
      "error.reload": "Reload",
      "catalog.fallback": "Model catalog unavailable — provider / model / effort fall back to text inputs",
      "apply.gateHint": "Save first; apply needs the generated patch in sync",
      "apply.upToDate": "Already matches the running config; nothing to apply",
      "apply.unsavedHint": "Unsaved changes: Save first, then Apply",
      "apply.confirmTitle": "Confirm restart",
      "apply.summary": "What will be written",
      "apply.rosterCount": "plans",
      "apply.roleUnit": "roles",
      "apply.sessions": "Sessions",
      "apply.subagents": "Subagents",
      "apply.unknown": "unknown",
      "apply.interruptNotice": "The main session auto-resumes; sub-level sessions and running shell tasks of other sessions will be interrupted",
      "apply.cancel": "Cancel",
      "apply.confirm": "Restart now",
      "apply.restarting": "Restarting…",
      "apply.timeout": "Timed out — check that the DSH host restarted, then retry",
      "apply.retry": "Retry",
      "apply.preflightFailed": "Preflight failed",
      "apply.appliedPrefix": "Applied at",
      "confirm.deleteTitle": "Delete plan",
      "confirm.deleteBody": "The plan and its roles are removed from the draft; saving makes it permanent.",
      "confirm.ok": "Delete",
      "confirm.cancel": "Cancel",
      "light.precheck": "Local precheck"
    };
    // @roster-locale-en-end

    const NS = 'roster';
    const PAGE_ID = 'roster';
    const ROUTE = {
      read: '/dsh-roster/read',
      save: '/dsh-roster/save',
      preflight: '/dsh-roster/preflight',
      apply: '/dsh-roster/apply',
      seed: '/dsh-roster/seed',
      consumeApplied: '/dsh-roster/consume-applied',
      init: '/dsh-roster/init',
    };
    const POLL_INTERVAL_MS = 1000;
    const POLL_TIMEOUT_MS = 90000;
    const TOAST_MS = 6000;
    // 与 gen.mjs validate 的两条核心正则一致（宿主是权威，这里只做轻量预检提示）。
    const ID_RE = /^[a-z][a-z0-9-]*$/;
    const ROLE_NAME_RE = /^[a-z][a-z0-9_]*$/;

    // ---- 数据整形：草稿只保留已知字段（保证 dirty 对比与保存载荷干净） ----
    function normalizeRoster(roster) {
      const src = roster !== null && typeof roster === 'object' && !Array.isArray(roster) ? roster : {};
      const rosters = Array.isArray(src.rosters) ? src.rosters : [];
      return {
        default: typeof src.default === 'string' ? src.default : '',
        childPreset: typeof src.childPreset === 'string' ? src.childPreset : '',
        rosters: rosters.map((item, index) => {
          const it = item !== null && typeof item === 'object' && !Array.isArray(item) ? item : {};
          const roles = Array.isArray(it.roles) ? it.roles : [];
          // leadRules：仅字符串条目，逐条 trim、丢空行（textarea 的尾部空行不落库）；planMode 仅认 === true
          const leadRules = (Array.isArray(it.leadRules) ? it.leadRules : [])
            .filter(rule => typeof rule === 'string')
            .map(rule => rule.trim())
            .filter(rule => rule !== '');
          return {
            id: typeof it.id === 'string' ? it.id : '',
            name: typeof it.name === 'string' ? it.name : '',
            order: Number.isInteger(it.order) ? it.order : index + 1,
            leadRules,
            planMode: it.planMode === true,
            roles: roles.map((role) => {
              const r = role !== null && typeof role === 'object' && !Array.isArray(role) ? role : {};
              // 旧数据兼容：note 并入 description（description 非空时以「 — 」折叠），此后不再作为字段保留或上送。
              const description = typeof r.description === 'string' ? r.description : '';
              const note = typeof r.note === 'string' ? r.note : '';
              return {
                name: typeof r.name === 'string' ? r.name : '',
                description: note === '' ? description : (description === '' ? note : `${description} — ${note}`),
                writes: r.writes === true,
                provider: typeof r.provider === 'string' ? r.provider : '',
                model: typeof r.model === 'string' ? r.model : '',
                reasoningEffort: typeof r.reasoningEffort === 'string' ? r.reasoningEffort : '',
              };
            }),
          };
        }),
      };
    }

    function sameRoster(a, b) {
      return JSON.stringify(normalizeRoster(a)) === JSON.stringify(normalizeRoster(b));
    }

    // 单个方案是否与已保存版本一致（与 sameRoster 同样先规范化，避免尾部空行等误判）。
    function samePlan(a, b) {
      return sameRoster({ default: '', childPreset: '', rosters: [a] }, { default: '', childPreset: '', rosters: [b] });
    }

    function newRole() {
      return { name: '', description: '', writes: false, provider: '', model: '', reasoningEffort: '' };
    }

    // 新建方案默认值：id 用 plan-N（跳过已占用的 N，随时可改），order 接在现有最大值之后。
    function newRosterItem(order, name, id) {
      return { id, name, order, leadRules: [], planMode: false, roles: [newRole()] };
    }

    // 轻量本地预检：必填 + id / 角色名正则 + 重复；完整校验以宿主 save 的 errors 为准。
    function lightCheck(roster) {
      const issues = [];
      const normalized = normalizeRoster(roster);
      if (normalized.rosters.length === 0) issues.push('rosters 为空');
      const ids = new Set();
      normalized.rosters.forEach((item, index) => {
        const at = `rosters[${index}]`;
        if (item.id === '') issues.push(`${at}.id 必填`);
        else if (!ID_RE.test(item.id)) issues.push(`${at}.id 需匹配 /^[a-z][a-z0-9-]*$/`);
        else if (ids.has(item.id)) issues.push(`${at}.id 重复：${item.id}`);
        else ids.add(item.id);
        if (item.name === '') issues.push(`${at}.name 必填`);
        if (item.roles.length === 0) issues.push(`${at}.roles 为空`);
        const names = new Set();
            item.roles.forEach((role, roleIndex) => {
              const roleAt = `${at}.roles[${roleIndex}]`;
              if (role.name === '') issues.push(`${roleAt}.name 必填`);
              else if (!ROLE_NAME_RE.test(role.name)) issues.push(`${roleAt}.name 需匹配 /^[a-z][a-z0-9_]*$/`);
              else if (names.has(role.name)) issues.push(`${roleAt}.name 重复：${role.name}`);
              else names.add(role.name);
              // provider / model 必须成对：一空一非空报错；两者皆空时 effort 不能单独设置，皆有时 effort 留空合法。
              if ((role.provider === '') !== (role.model === '')) {
                issues.push(`${roleAt} provider 与 model 必须同时填写或同时留空`);
              } else if (role.provider === '' && role.reasoningEffort !== '') {
                issues.push(`${roleAt}.reasoningEffort 不能单独设置，需同时填写 provider 与 model`);
              }
            });
            item.leadRules.forEach((rule, ruleIndex) => {
              if (rule.includes('@@')) issues.push(`${at}.leadRules[${ruleIndex}] 不能包含 @@`);
            });
          });
      if (normalized.default === '') issues.push('default 未设置');
      else if (!normalized.rosters.some(item => item.id === normalized.default)) issues.push('default 未匹配任何 roster id');
      if (normalized.childPreset !== '' && !ID_RE.test(normalized.childPreset)) {
        issues.push('childPreset 需匹配 /^[a-z][a-z0-9-]*$/');
      }
      return issues;
    }

    // ---- HTTP：全部 POST + application/json；非 2xx / ok:false 抛错并携带 errors / warnings ----
    async function post(path, body) {
      let res;
      try {
        res = await fetch(path, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body === undefined ? {} : body),
        });
      } catch (err) {
        const error = new Error(String(err?.message ?? err));
        error.networkError = true;
        throw error;
      }
      let data = null;
      try { data = await res.json(); } catch { data = null; }
      const failed = !res.ok || (data !== null && typeof data === 'object' && data.ok === false);
      if (failed) {
        const errors = Array.isArray(data?.errors) ? data.errors.map(String) : [];
        const warnings = Array.isArray(data?.warnings) ? data.warnings.map(String) : [];
        const detail = typeof data?.error === 'string' ? data.error : '';
        const error = new Error(errors.length > 0 ? errors.join('\n') : (detail !== '' ? detail : `HTTP ${res.status}`));
        error.errors = errors;
        error.warnings = warnings;
        if (detail !== '') error.detail = detail;
        throw error;
      }
      return data;
    }

    function fmtTime(ts) {
      const d = new Date(ts);
      const pad = (n) => String(n).padStart(2, '0');
      return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
    }

    // ---- 模型目录：catalog().groups → providers → models → reasoning.efforts ----
    function providerOptions(catalog, current) {
      const options = (catalog?.groups ?? []).map(group => ({
        value: group.id,
        label: typeof group.name === 'string' && group.name !== '' && group.name !== group.id ? group.name : group.id,
        title: group.id,
      }));
      if (typeof current === 'string' && current !== '' && !options.some(o => o.value === current)) {
        options.push({ value: current, label: `${current} *` });
      }
      return options;
    }

    function modelOptions(catalog, provider, current) {
      const group = (catalog?.groups ?? []).find(g => g.id === provider);
      const options = (group?.models ?? []).map(m => ({
        value: m.id,
        label: typeof m.name === 'string' && m.name !== '' && m.name !== m.id ? m.name : m.id,
        title: m.id,
      }));
      if (typeof current === 'string' && current !== '' && !options.some(o => o.value === current)) {
        options.push({ value: current, label: `${current} *` });
      }
      return options;
    }

    function effortOptions(catalog, provider, model, current) {
      // provider / model 未成对填写时不给候选，CatalogField 会退回带「不预设」占位的文本输入。
      if (provider === '' || model === '') return [];
      const group = (catalog?.groups ?? []).find(g => g.id === provider);
      const entry = (group?.models ?? []).find(m => m.id === model);
      const options = (entry?.reasoning?.efforts ?? []).map(e => ({
        value: e.id,
        label: typeof e.name === 'string' && e.name !== '' && e.name !== e.id ? e.name : e.id,
        title: e.id,
      }));
      if (typeof current === 'string' && current !== '' && !options.some(o => o.value === current)) {
        options.push({ value: current, label: `${current} *` });
      }
      return options;
    }

    // ---- 主题样式：组件局部 <style>，卸载即移除；只用 --dsw-alias-* token ----
    const CSS_TEXT = `
.roster-page{display:flex;flex-direction:column;gap:12px;padding:16px;height:100%;min-height:0;overflow:auto;color:var(--dsw-alias-label-primary);font-size:13px;line-height:1.5}
.roster-page-center{align-items:center;justify-content:center}
.roster-card{border:0.5px solid var(--dsw-alias-border-l3);border-radius:10px;background:var(--dsw-alias-bg-layer-1);padding:12px 14px;display:flex;flex-direction:column;gap:10px}
.roster-card-title{font-weight:600;font-size:13px}
.roster-card-flex{flex:1;min-height:0;overflow:auto}
.roster-toolbar-bottom{position:sticky;bottom:0;flex-shrink:0;padding:12px 0 2px;background:var(--dsw-alias-bg-layer-1)}
.roster-title-row{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
.roster-muted{color:var(--dsw-alias-label-secondary);font-size:12px}
.roster-field-list{margin:0;padding-left:18px;color:var(--dsw-alias-label-primary)}
.roster-toolbar{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.roster-spacer{flex:1}
.roster-btn{border:0.5px solid var(--dsw-alias-border-l3);background:transparent;color:var(--dsw-alias-label-primary);border-radius:6px;padding:4px 12px;cursor:pointer;font:inherit;font-size:12px}
.roster-btn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}
.roster-btn:disabled{opacity:0.45;cursor:default}
.roster-btn-primary{background:var(--dsw-alias-button-primary-fill);border-color:transparent;color:var(--dsw-alias-label-primary-foreground)}
.roster-btn-primary:hover:not(:disabled){background:var(--dsw-alias-button-primary-hover)}
.roster-btn-danger{color:var(--dsw-alias-state-error-primary);border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 40%,transparent)}
.roster-link-btn{border:none;background:none;color:var(--dsw-alias-label-tertiary);cursor:pointer;font:inherit;font-size:11px;padding:2px 4px}
.roster-link-btn:hover{color:var(--dsw-alias-state-error-primary)}
.roster-row-actions{display:flex;align-items:center;gap:2px;flex-shrink:0}
.roster-copy-btn{border:none;background:none;color:var(--dsw-alias-label-tertiary);cursor:pointer;font:inherit;font-size:11px;padding:2px 4px}
.roster-copy-btn:hover{color:var(--dsw-alias-label-primary)}
.roster-main{display:flex;gap:12px;align-items:stretch;min-height:0;flex:1}
.roster-list-col{width:260px;flex-shrink:0;display:flex;flex-direction:column;gap:6px}
.roster-list-title{color:var(--dsw-alias-label-caption);font-size:11px;letter-spacing:0.04em;text-transform:uppercase}
.roster-list-head{display:flex;align-items:center;justify-content:space-between;gap:6px}
.roster-row{display:flex;align-items:center;gap:8px;padding:6px 8px;border:0.5px solid var(--dsw-alias-border-l2);border-radius:8px;cursor:pointer}
.roster-row:hover{background:var(--dsw-alias-interactive-bg-hover)}
.roster-row-active{border-color:var(--dsw-alias-state-business-primary);background:var(--dsw-alias-bg-layer-2)}
.roster-row-text{flex:1;min-width:0}
.roster-row-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.roster-row-id{color:var(--dsw-alias-label-tertiary);font-size:11px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.roster-row-tags{display:flex;align-items:center;gap:4px;flex-shrink:0}
.roster-detail-col{flex:1;min-width:0;display:flex;flex-direction:column;gap:12px}
.roster-meta-row{display:flex;gap:12px;flex-wrap:wrap}
.roster-field{display:flex;flex-direction:column;gap:4px;min-width:0}
.roster-field-label{color:var(--dsw-alias-label-secondary);font-size:11px}
.roster-input{background:var(--dsw-alias-bg-layer-2);border:0.5px solid var(--dsw-alias-border-l3);border-radius:6px;color:var(--dsw-alias-label-primary);padding:4px 8px;font:inherit;font-size:12px;min-width:0}
.roster-input:focus{outline:1.5px solid var(--dsw-alias-state-business-primary)}
.roster-input:disabled{opacity:0.5;cursor:default}
.roster-textarea{resize:vertical;min-height:96px;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;line-height:1.45}
.roster-select{background:var(--dsw-alias-bg-layer-2);border:0.5px solid var(--dsw-alias-border-l3);border-radius:6px;color:var(--dsw-alias-label-primary);padding:4px 6px;font:inherit;font-size:12px;min-width:0}
.roster-select:focus{outline:1.5px solid var(--dsw-alias-state-business-primary)}
.roster-child-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.roster-child-row .roster-input{flex:1 1 200px}
.roster-roles-table{width:100%;border-collapse:collapse;table-layout:fixed}
.roster-roles-table th{text-align:left;font-weight:500;color:var(--dsw-alias-label-secondary);font-size:11px;padding:4px 6px;border-bottom:0.5px solid var(--dsw-alias-border-l2);white-space:nowrap}
.roster-roles-table td{padding:4px 6px;border-bottom:0.5px solid var(--dsw-alias-border-l2);vertical-align:middle}
.roster-roles-table .roster-input,.roster-roles-table .roster-select{width:100%;min-width:0;box-sizing:border-box}
.roster-roles-table td{overflow:hidden}
.roster-input-note{font-size:11px;color:var(--dsw-alias-label-tertiary)}
.roster-tag{flex-shrink:0;font-size:10px;line-height:1;padding:3px 7px;border-radius:999px;border:0.5px solid var(--dsw-alias-border-l3);white-space:nowrap}
.roster-tag-applied{color:var(--dsw-alias-state-success-primary);border-color:color-mix(in srgb,var(--dsw-alias-state-success-primary) 35%,transparent)}
.roster-tag-pending{color:var(--dsw-alias-state-warn-primary);border-color:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 35%,transparent)}
.roster-tag-unsaved{color:var(--dsw-alias-label-tertiary)}
.roster-tag-default{color:var(--dsw-alias-state-business-primary);border-color:color-mix(in srgb,var(--dsw-alias-state-business-primary) 35%,transparent)}
.roster-notice-warn{color:var(--dsw-alias-state-warn-primary);font-size:12px}
.roster-panel-stack{display:flex;flex-direction:column;gap:8px}
.roster-error-panel{border:0.5px solid color-mix(in srgb,var(--dsw-alias-state-error-primary) 30%,transparent);background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 8%,transparent);color:var(--dsw-alias-state-error-primary);border-radius:8px;padding:8px 10px;font-size:12px;white-space:pre-wrap}
.roster-warn-panel{border:0.5px solid color-mix(in srgb,var(--dsw-alias-state-warn-primary) 30%,transparent);background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 8%,transparent);color:var(--dsw-alias-state-warn-primary);border-radius:8px;padding:8px 10px;font-size:12px;white-space:pre-wrap}
.roster-status-bar{display:flex;gap:14px;flex-wrap:wrap;align-items:center;color:var(--dsw-alias-label-tertiary);font-size:11px}
.roster-status-item{display:flex;align-items:center;gap:6px}
.roster-dot{width:8px;height:8px;border-radius:50%;flex-shrink:0}
.roster-dot-dirty{background:var(--dsw-alias-state-warn-primary)}
.roster-dot-clean{background:var(--dsw-alias-state-success-primary)}
.roster-modal-backdrop{position:fixed;inset:0;background:color-mix(in srgb,var(--dsw-alias-bg-base) 55%,transparent);display:flex;align-items:center;justify-content:center;z-index:40}
.roster-modal{background:var(--dsw-alias-bg-layer-1);border:0.5px solid var(--dsw-alias-border-l3);border-radius:12px;padding:16px;width:480px;max-width:calc(100vw - 48px);max-height:80vh;overflow:auto;display:flex;flex-direction:column;gap:10px}
.roster-modal-title{font-weight:600;font-size:14px}
.roster-modal-body{display:flex;flex-direction:column;gap:8px;font-size:13px}
.roster-modal-footer{display:flex;justify-content:flex-end;gap:8px}
.roster-summary{display:flex;flex-direction:column;gap:4px;color:var(--dsw-alias-label-secondary)}
.roster-summary-line{font-variant-numeric:tabular-nums}
.roster-overlay{position:fixed;inset:0;background:color-mix(in srgb,var(--dsw-alias-bg-base) 72%,transparent);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;z-index:50;color:var(--dsw-alias-label-primary)}
.roster-spin{width:22px;height:22px;border-radius:50%;border:2.5px solid var(--dsw-alias-border-l3);border-top-color:var(--dsw-alias-state-business-primary);animation:roster-spin 0.9s linear infinite}
@keyframes roster-spin{to{transform:rotate(360deg)}}
.roster-toast{position:fixed;bottom:18px;left:50%;transform:translateX(-50%);background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-primary);border:0.5px solid var(--dsw-alias-border-l3);border-radius:8px;padding:6px 14px;z-index:60;font-size:12px}
.roster-boundary-error{margin:0;white-space:pre-wrap;color:var(--dsw-alias-state-error-primary);font-size:12px}
`;

    const S = {
      page: 'roster-page',
      pageCenter: 'roster-page-center',
      card: 'roster-card',
      cardTitle: 'roster-card-title',
      cardFlex: 'roster-card-flex',
      titleRow: 'roster-title-row',
      muted: 'roster-muted',
      fieldList: 'roster-field-list',
      toolbar: 'roster-toolbar',
      toolbarBottom: 'roster-toolbar-bottom',
      spacer: 'roster-spacer',
      btn: 'roster-btn',
      btnPrimary: 'roster-btn-primary',
      btnDanger: 'roster-btn-danger',
      linkBtn: 'roster-link-btn',
      rowActions: 'roster-row-actions',
      copyBtn: 'roster-copy-btn',
      main: 'roster-main',
      listCol: 'roster-list-col',
      listTitle: 'roster-list-title',
      listHead: 'roster-list-head',
      row: 'roster-row',
      rowActive: 'roster-row-active',
      rowText: 'roster-row-text',
      rowName: 'roster-row-name',
      rowId: 'roster-row-id',
      rowTags: 'roster-row-tags',
      detailCol: 'roster-detail-col',
      metaRow: 'roster-meta-row',
      field: 'roster-field',
      fieldLabel: 'roster-field-label',
      input: 'roster-input',
      textarea: 'roster-textarea',
      inputNote: 'roster-input-note',
      select: 'roster-select',
      childRow: 'roster-child-row',
      rolesTable: 'roster-roles-table',
      tag: 'roster-tag',
      tagApplied: 'roster-tag-applied',
      tagPending: 'roster-tag-pending',
      tagUnsaved: 'roster-tag-unsaved',
      tagDefault: 'roster-tag-default',
      noticeWarn: 'roster-notice-warn',
      panelStack: 'roster-panel-stack',
      errorPanel: 'roster-error-panel',
      warnPanel: 'roster-warn-panel',
      statusBar: 'roster-status-bar',
      statusItem: 'roster-status-item',
      dot: 'roster-dot',
      dotDirty: 'roster-dot-dirty',
      dotClean: 'roster-dot-clean',
      modalBackdrop: 'roster-modal-backdrop',
      modal: 'roster-modal',
      modalTitle: 'roster-modal-title',
      modalBody: 'roster-modal-body',
      modalFooter: 'roster-modal-footer',
      summary: 'roster-summary',
      summaryLine: 'roster-summary-line',
      overlay: 'roster-overlay',
      spin: 'roster-spin',
      toast: 'roster-toast',
      boundaryError: 'roster-boundary-error',
    };

    // ---- 自绘基础控件 ----
    function Button({ kind, disabled, title, onClick, children }) {
      const cls = kind === 'primary' ? `${S.btn} ${S.btnPrimary}`
        : kind === 'danger' ? `${S.btn} ${S.btnDanger}`
        : S.btn;
      return h('button', { className: cls, type: 'button', disabled: disabled === true, title, onClick }, children);
    }

    function TextInput({ value, disabled, title, onChange, ariaLabel, type, placeholder }) {
      return h('input', {
        className: S.input,
        type: type === undefined ? 'text' : type,
        value: typeof value === 'string' || typeof value === 'number' ? String(value) : '',
        disabled: disabled === true,
        title,
        placeholder,
        'aria-label': ariaLabel,
        onChange: (e) => { onChange(e.target.value); },
      });
    }

    function NumberInput({ value, onChange, ariaLabel }) {
      return h('input', {
        className: S.input,
        type: 'number',
        value: Number.isInteger(value) ? String(value) : '',
        'aria-label': ariaLabel,
        onChange: (e) => {
          const n = Number.parseInt(e.target.value, 10);
          if (Number.isInteger(n)) onChange(n);
        },
      });
    }

    function Select({ value, options, onChange, title, ariaLabel, placeholder }) {
      // 空选项永远排在首位（占位文案标注含义），保证任何下拉都能把值清空；
      // 当前值不在候选里时以 `值 *` 兜底追加，避免编辑丢数据。
      const opts = options.filter(o => o.value !== '');
      if (typeof value === 'string' && value !== '' && !opts.some(o => o.value === value)) {
        opts.push({ value, label: `${value} *` });
      }
      opts.unshift({ value: '', label: placeholder === undefined ? '—' : placeholder });
      return h('select', {
        className: S.select,
        value,
        title,
        'aria-label': ariaLabel,
        onChange: (e) => { onChange(e.target.value); },
      }, opts.map(o => h('option', { key: o.value, value: o.value, title: o.title }, o.label)));
    }

    // Lead 规则多行编辑：本地草稿态，击键不触发整页重渲；失焦 / Ctrl+Enter 才按行提交。
    function LeadRulesInput({ value, onCommit, ariaLabel, placeholder }) {
      const source = Array.isArray(value) ? value.join('\n') : '';
      const [draft, setDraft] = React.useState(source);
      const lastSyncRef = React.useRef(source);
      // 外部值变化（保存后 refresh 会规范化 leadRules）时同步本地草稿；自己刚提交的内容不回写
      React.useEffect(() => {
        if (source !== lastSyncRef.current) {
          lastSyncRef.current = source;
          setDraft(source);
        }
      }, [source]);
      const commit = () => {
        if (draft !== source) onCommit(draft);
      };
      return h('textarea', {
        className: `${S.input} ${S.textarea}`,
        rows: 6,
        value: draft,
        placeholder,
        'aria-label': ariaLabel,
        spellCheck: false,
        onChange: (e) => { setDraft(e.target.value); },
        onBlur: commit,
        onKeyDown: (e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            commit();
          }
        },
      });
    }

    function Modal({ title, footer, children }) {
      return h('div', { className: S.modalBackdrop },
        h('div', { className: S.modal, role: 'dialog', 'aria-modal': true },
          h('div', { className: S.modalTitle }, title),
          h('div', { className: S.modalBody }, children),
          h('div', { className: S.modalFooter }, footer)));
    }

    // provider / model / effort 三列共用：目录可用时下拉（当前值不在目录则保留为额外选项），
    // 目录缺失或该列没有可选值时退回文本输入。
    function CatalogField({ kind, row, catalogState, onPatch, label, placeholder }) {
      // roster 字段名是 reasoningEffort；kind='effort' 只是列名，读写都映射过去，避免写进无效字段。
      const key = kind === 'effort' ? 'reasoningEffort' : kind;
      const value = row[key];
      const ready = catalogState.stage === 'ready' && catalogState.value !== null;
      if (!ready) return h(TextInput, { value, onChange: v => onPatch({ [key]: v }), title: label, ariaLabel: label, placeholder });
      const options = kind === 'provider' ? providerOptions(catalogState.value, value)
        : kind === 'model' ? modelOptions(catalogState.value, row.provider, value)
        : effortOptions(catalogState.value, row.provider, row.model, value);
      if (options.length === 0) return h(TextInput, { value, onChange: v => onPatch({ [key]: v }), title: label, ariaLabel: label, placeholder });
      return h(Select, { value, options, onChange: v => onPatch({ [key]: v }), title: label, ariaLabel: label, placeholder });
    }

    // ---- 侧边栏入口图标：只接收 { size, active }；线条图 lead 节点 + 三行角色，currentColor ----
    function PanelIcon(props) {
      const size = typeof props?.size === 'number' && props.size > 0 ? props.size : 24;
      const stroke = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round' };
      return h('svg', { viewBox: '0 0 24 24', width: size, height: size, 'aria-hidden': true, style: { display: 'block' } },
        h('circle', { cx: 5.5, cy: 5, r: 2.4, ...stroke }),
        h('line', { x1: 5.5, y1: 7.6, x2: 5.5, y2: 20, ...stroke, strokeWidth: 1.3 }),
        h('circle', { cx: 5.5, cy: 11, r: 1.5, ...stroke }),
        h('circle', { cx: 5.5, cy: 15.5, r: 1.5, ...stroke }),
        h('circle', { cx: 5.5, cy: 20, r: 1.5, ...stroke }),
        h('line', { x1: 10, y1: 5, x2: 19.5, y2: 5, ...stroke }),
        h('line', { x1: 10, y1: 11, x2: 19.5, y2: 11, ...stroke }),
        h('line', { x1: 10, y1: 15.5, x2: 19.5, y2: 15.5, ...stroke }),
        h('line', { x1: 10, y1: 20, x2: 19.5, y2: 20, ...stroke }));
    }

    // ---- 错误边界：页面内任何组件抛错都不拖垮面板槽位 ----
    class PageBoundary extends React.Component {
      constructor(props) {
        super(props);
        this.state = { error: null };
      }

      static getDerivedStateFromError(error) {
        return { error };
      }

      render() {
        if (this.state.error !== null) {
          const t = typeof this.props.t === 'function' ? this.props.t : (key) => key;
          return h('div', { className: `${S.page} ${S.pageCenter}` },
            h('style', null, CSS_TEXT),
            h('div', { className: `${S.card} ${S.pageCenter}` },
              h('div', { className: S.cardTitle }, t('error.boundary')),
              h('pre', { className: S.boundaryError }, String(this.state.error?.message ?? this.state.error)),
              h(Button, { onClick: () => { this.setState({ error: null }); } }, t('error.reload'))));
        }
        return h(PageInner, this.props);
      }
    }

    function UnconfiguredPanel({ t }) {
      return h('div', { className: `${S.page} ${S.pageCenter}` },
        h('style', null, CSS_TEXT),
        h('div', { className: S.card, style: { maxWidth: 560 } },
          h('div', { className: S.cardTitle }, t('status.unconfiguredTitle')),
          h('div', { className: S.muted }, t('status.unconfiguredDesc')),
          h('div', { className: S.fieldLabel }, t('status.configFields')),
          h('ul', { className: S.fieldList },
            h('li', null, 'rosterPath'),
            h('li', null, 'templatePath'),
            h('li', null, 'patchPath')),
          h('div', { className: S.muted }, t('status.configHint'))));
    }

    function BusyPanel({ t }) {
      return h('div', { className: `${S.page} ${S.pageCenter}` },
        h('style', null, CSS_TEXT),
        h('div', { className: S.muted }, t('status.loading')));
    }

    function ErrorPanel({ t, message, onReload }) {
      return h('div', { className: `${S.page} ${S.pageCenter}` },
        h('style', null, CSS_TEXT),
        h('div', { className: S.card, style: { maxWidth: 560 } },
          h('div', { className: S.errorPanel }, message),
          h('div', null, h(Button, { onClick: onReload }, t('error.reload')))));
    }

    // ---- 页面主体 ----
    function PageInner({ t, api }) {
      const [loadState, setLoadState] = React.useState({ stage: 'loading' });
      const [saved, setSaved] = React.useState(null);
      const [draft, setDraft] = React.useState(null);
      const [saveState, setSaveState] = React.useState({ stage: 'idle' });
      const [applyState, setApplyState] = React.useState({ stage: 'idle' });
      const [deleteTarget, setDeleteTarget] = React.useState(null);
      const [selected, setSelected] = React.useState(0);
      const [catalogState, setCatalogState] = React.useState({ stage: 'loading' });
      const [presets, setPresets] = React.useState([]);
      const [childAdvanced, setChildAdvanced] = React.useState(false);
      const [seedState, setSeedState] = React.useState(null);
      const [initBusy, setInitBusy] = React.useState(false);
      const [initError, setInitError] = React.useState(null);
      const [toast, setToast] = React.useState(null);
      const pollRef = React.useRef(null);
      const deadlineRef = React.useRef(0);
      const toastTimerRef = React.useRef(null);

      const stopPolling = React.useCallback(() => {
        if (pollRef.current !== null) {
          clearInterval(pollRef.current);
          pollRef.current = null;
        }
      }, []);

      React.useEffect(() => () => {
        stopPolling();
        if (toastTimerRef.current !== null) clearTimeout(toastTimerRef.current);
      }, [stopPolling]);

      const showToast = React.useCallback((text) => {
        setToast(text);
        if (toastTimerRef.current !== null) clearTimeout(toastTimerRef.current);
        toastTimerRef.current = setTimeout(() => setToast(null), TOAST_MS);
      }, []);

      // preferred：保存后重读时保留当前选中方案（先按 id 找，找不到再退回原索引 / 0）。
      const refresh = React.useCallback(async (preferred = null) => {
        setLoadState({ stage: 'loading' });
        try {
          const data = await api.read();
          if (data === null || typeof data !== 'object' || data.ok !== true) throw new Error(t('error.network'));
          if (data.configured !== true) {
            setSaved(null);
            setDraft(null);
            setLoadState({ stage: 'unconfigured' });
            return;
          }
          // 子智能体模式候选：read() 附带的 preset id 列表（宿主未提供时为空，下拉只剩「与主 agent 相同」与当前值兜底）
          setPresets(Array.isArray(data.presets) ? data.presets.filter(id => typeof id === 'string') : []);
          const roster = normalizeRoster(data.roster !== null && typeof data.roster === 'object' ? data.roster : {});
          setSeedState(data.seed !== null && typeof data.seed === 'object' && !Array.isArray(data.seed) ? normalizeRoster(data.seed) : null);
          // applied：整份 patch 是否与服务正在跑的一致（列表头待应用提示）；appliedDefault：当前运行的默认方案
          setSaved({
            roster,
            dirty: data.dirty,
            applied: data.applied === true || data.applied === false ? data.applied : null,
            appliedDefault: typeof data.appliedDefault === 'string' && data.appliedDefault !== '' ? data.appliedDefault : null,
          });
          setDraft(roster);
          const keepId = typeof preferred?.id === 'string' ? preferred.id : '';
          const keepIndex = Number.isInteger(preferred?.index) ? preferred.index : -1;
          const byId = keepId === '' ? -1 : roster.rosters.findIndex(item => item.id === keepId);
          const fallback = keepIndex >= 0 && keepIndex < roster.rosters.length ? keepIndex : 0;
          setSelected(byId >= 0 ? byId : fallback);
          setLoadState({ stage: 'ready' });
        } catch (err) {
          setLoadState({ stage: 'error', message: err?.networkError === true ? t('error.network') : String(err?.message ?? err) });
        }
      }, [api, t]);

      React.useEffect(() => {
        void refresh();
        // 页面加载即读走 applied marker：重启完成后打开本页 → toast「已应用 HH:MM」
        void (async () => {
          try {
            const data = await api.consumeApplied();
            if (data !== null && typeof data === 'object' && data.ok === true && typeof data.appliedAt === 'number') {
              showToast(`${t('apply.appliedPrefix')} ${fmtTime(data.appliedAt)}`);
            }
          } catch { /* 没有 marker 就算了 */ }
        })();
        // 模型目录尽力而为：失败就退回文本输入，不阻塞页面
        void (async () => {
          const value = await api.catalog();
          setCatalogState(value === null ? { stage: 'fallback' } : { stage: 'ready', value });
        })();
      }, [refresh, api, showToast, t]);

      const runPolling = React.useCallback(() => {
        stopPolling();
        deadlineRef.current = Date.now() + POLL_TIMEOUT_MS;
        pollRef.current = setInterval(() => {
          void (async () => {
            try {
              const data = await api.consumeApplied();
              if (data !== null && typeof data === 'object' && data.ok === true && typeof data.appliedAt === 'number') {
                stopPolling();
                window.location.reload();
                return;
              }
            } catch { /* 重启窗口期请求会失败，继续轮询直到超时 */ }
            if (Date.now() > deadlineRef.current) {
              stopPolling();
              setApplyState({ stage: 'timeout' });
            }
          })();
        }, POLL_INTERVAL_MS);
      }, [api, stopPolling]);

      // ---- 草稿操作 ----
      const patchRoster = (index, patch) => setDraft((prev) => {
        if (prev === null || index < 0 || index >= prev.rosters.length) return prev;
        const old = prev.rosters[index];
        const rosters = prev.rosters.map((item, i) => (i === index ? { ...item, ...patch } : item));
        const next = { ...prev, rosters };
        // 改 id 时同步顶层引用：默认方案与子智能体模式若指向旧 id，跟到新 id，避免 default / childPreset 悬空。
        if (patch.id !== undefined && patch.id !== old.id) {
          if (next.default === old.id) next.default = patch.id;
          if (old.id !== '' && next.childPreset === old.id) next.childPreset = patch.id;
        }
        return next;
      });

      // 顶层字段（childPreset）：只改 draft 顶层，不动 rosters。
      const patchTopLevel = (key, value) => setDraft((prev) => (prev === null ? prev : { ...prev, [key]: value }));

      const setDefault = (index) => setDraft((prev) => {
        if (prev === null || index < 0 || index >= prev.rosters.length) return prev;
        const id = prev.rosters[index].id;
        return id === '' ? prev : { ...prev, default: id };
      });

      const patchRole = (rosterIndex, roleIndex, patch) => setDraft((prev) => {
        if (prev === null) return prev;
        const rosters = prev.rosters.map((item, i) => {
          if (i !== rosterIndex) return item;
          const roles = item.roles.map((role, j) => (j === roleIndex ? { ...role, ...patch } : role));
          return { ...item, roles };
        });
        return { ...prev, rosters };
      });

      const addRole = (rosterIndex) => setDraft((prev) => {
        if (prev === null) return prev;
        const rosters = prev.rosters.map((item, i) => (i === rosterIndex ? { ...item, roles: [...item.roles, newRole()] } : item));
        return { ...prev, rosters };
      });

      const removeRole = (rosterIndex, roleIndex) => setDraft((prev) => {
        if (prev === null) return prev;
        const rosters = prev.rosters.map((item, i) => {
          if (i !== rosterIndex) return item;
          return { ...item, roles: item.roles.filter((_, j) => j !== roleIndex) };
        });
        return { ...prev, rosters };
      });

      const addRoster = () => {
        const nextIndex = draft === null ? 0 : draft.rosters.length;
        setDraft((prev) => {
          if (prev === null) return prev;
          const usedIds = new Set(prev.rosters.map(item => item.id));
          let seq = prev.rosters.length + 1;
          while (usedIds.has(`plan-${seq}`)) seq += 1;
          const maxOrder = prev.rosters.reduce((m, it) => (Number.isInteger(it.order) && it.order > m ? it.order : m), 0);
          return { ...prev, rosters: [...prev.rosters, newRosterItem(maxOrder + 1, t('roster.defaultName'), `plan-${seq}`)] };
        });
        setSelected(nextIndex);
      };

      // 复制方案：深拷贝角色表、规则与计划模式，紧接源方案插入并选中；新 id 唯一，可随时改。
      const copyRoster = (index) => {
        if (draft === null || index < 0 || index >= draft.rosters.length) return;
        setDraft((prev) => {
          if (prev === null || index < 0 || index >= prev.rosters.length) return prev;
          const source = prev.rosters[index];
          const usedIds = new Set([...prev.rosters.map(item => item.id), ...presets]);
          const base = source.id !== '' ? source.id : 'plan';
          let id = `${base}-copy`;
          let seq = 2;
          while (usedIds.has(id)) {
            id = `${base}-copy-${seq}`;
            seq += 1;
          }
          const maxOrder = prev.rosters.reduce((m, it) => (Number.isInteger(it.order) && it.order > m ? it.order : m), 0);
          const sourceName = source.name !== '' ? source.name : t('roster.defaultName');
          const copy = {
            id,
            name: `${sourceName} ${t('roster.copySuffix')}`,
            order: maxOrder + 1,
            leadRules: [...source.leadRules],
            planMode: source.planMode === true,
            roles: source.roles.map(role => ({ ...role })),
          };
          const rosters = [...prev.rosters.slice(0, index + 1), copy, ...prev.rosters.slice(index + 1)];
          return { ...prev, rosters };
        });
        setSelected(index + 1);
      };

      // 空态「从示例创建」：优先用 /read 缓存的 seed，否则 POST /dsh-roster/seed；只写草稿，不自动保存。
      const createFromSeed = async () => {
        let seed = seedState;
        if (seed === null) {
          try {
            const data = await api.seed();
            if (data !== null && typeof data === 'object' && data.ok === true
              && data.seed !== null && typeof data.seed === 'object' && !Array.isArray(data.seed)) {
              seed = data.seed;
            }
          } catch { /* 拿不到示例就提示网络错误 */ }
        }
        if (seed === null) {
          showToast(t('error.network'));
          return;
        }
        const roster = normalizeRoster(seed);
        setSeedState(roster);
        setDraft(roster);
        setSelected(0);
      };

      // 空态「初始化文件」：POST /dsh-roster/init 把 seed roster 与模板主段写入应用目录；成功 toast 后 refresh。
      const initFiles = async () => {
        setInitBusy(true);
        setInitError(null);
        try {
          const data = await api.init();
          if (data === null || typeof data !== 'object' || data.ok !== true) {
            setInitError(typeof data?.error === 'string' && data.error !== '' ? data.error : t('error.network'));
            return;
          }
          const files = Array.isArray(data.written) ? data.written.map(String) : [];
          showToast(`${t('roster.initDone')}${files.length > 0 ? files.join(', ') : '—'}`);
          await refresh();
        } catch (err) {
          setInitError(err?.networkError === true ? t('error.network') : String(err?.message ?? err));
        } finally {
          setInitBusy(false);
        }
      };

      const removeRoster = (index) => {
        if (draft === null || index < 0 || index >= draft.rosters.length) return;
        const current = selected >= 0 && selected < draft.rosters.length ? selected : Math.max(0, draft.rosters.length - 1);
        const nextLen = draft.rosters.length - 1;
        const nextSelected = index < current ? current - 1
          : (index === current ? Math.max(0, Math.min(current, nextLen - 1)) : current);
        setSelected(nextSelected);
        setDraft((prev) => {
          if (prev === null || index < 0 || index >= prev.rosters.length) return prev;
          const removed = prev.rosters[index];
          const rosters = prev.rosters.filter((_, i) => i !== index);
          const fallback = rosters.length > 0 ? rosters[0].id : '';
          const next = { ...prev, rosters };
          if (removed.id !== '' && prev.default === removed.id) next.default = fallback;
          return next;
        });
      };

      // ---- 派生状态 ----
      const draftDirty = loadState.stage === 'ready' && saved !== null && !sameRoster(draft, saved.roster);
      const alreadyApplied = saved !== null && saved.applied === true;
      const canApply = loadState.stage === 'ready' && saved !== null && saved.dirty === false && !draftDirty && !alreadyApplied;
      const applyUpToDate = alreadyApplied && saved !== null && saved.dirty === false && !draftDirty;
      const applyBlockedTitle = applyUpToDate
        ? t('apply.upToDate') : draftDirty ? t('apply.unsavedHint') : t('apply.gateHint');
      const applyBusy = applyState.stage === 'busy' || applyState.stage === 'confirm' || applyState.stage === 'restarting' || applyState.stage === 'timeout';
      const saving = saveState.stage === 'busy';
      const lightIssues = loadState.stage === 'ready' && draft !== null ? lightCheck(draft) : [];
      const selIndex = draft === null ? 0 : (selected >= 0 && selected < draft.rosters.length ? selected : Math.max(0, draft.rosters.length - 1));
      const unknownOf = (value) => (value === null || value === undefined ? t('apply.unknown') : String(value));
      // 行内状态：「当前默认」标当前运行配置的默认方案（唯一）；「待生效」标草稿里新选但尚未应用的默认方案；
      // 「未保存」按方案逐一对比草稿与已保存版本，不再只看当前选中行。整份配置是否已应用由列表头表达。
      const savedById = saved !== null ? new Map(saved.roster.rosters.map(savedItem => [savedItem.id, savedItem])) : new Map();
      const runningDefault = saved !== null && typeof saved.appliedDefault === 'string' ? saved.appliedDefault : null;
      const rowStateOf = (entry) => ({
        isDefault: entry.id !== '' && draft !== null && draft.default === entry.id,
        isApplied: runningDefault !== null && entry.id === runningDefault,
        unsaved: saved === null || !savedById.has(entry.id) || !samePlan(entry, savedById.get(entry.id)),
      });

      // ---- 动作 ----
      const doSave = async () => {
        if (draft === null) return;
        setSaveState({ stage: 'busy' });
        try {
          const data = await api.save(normalizeRoster(draft));
          const changed = data !== null && typeof data === 'object' && data.changed === true;
          const warnings = data !== null && Array.isArray(data.warnings) ? data.warnings : [];
          setSaveState({ stage: 'ok', changed, warnings });
          showToast(`${t('save.saved')} · ${changed ? t('save.changedTrue') : t('save.changedFalse')}`);
          await refresh({ id: draft.rosters[selIndex]?.id ?? '', index: selIndex });
        } catch (err) {
          setSaveState({
            stage: 'fail',
            errors: err?.networkError === true ? [t('error.network')]
              : Array.isArray(err?.errors) && err.errors.length > 0 ? err.errors
              : [String(err?.message ?? err)],
            warnings: err?.warnings ?? [],
          });
        }
      };

      const startApply = async () => {
        setApplyState({ stage: 'busy' });
        try {
          const gate = await api.preflight();
          if (gate === null || typeof gate !== 'object' || gate.ok !== true) {
            setApplyState({ stage: 'preflightFailed', errors: Array.isArray(gate?.errors) ? gate.errors : [t('error.network')] });
            return;
          }
          setApplyState({ stage: 'confirm', gate });
        } catch (err) {
          setApplyState({ stage: 'preflightFailed', errors: [err?.networkError === true ? t('error.network') : String(err?.message ?? err)] });
        }
      };

      const confirmApply = async () => {
        setApplyState({ stage: 'busy' });
        try {
          const data = await api.apply();
          if (data === null || typeof data !== 'object' || data.ok !== true) {
            setApplyState({ stage: 'preflightFailed', errors: Array.isArray(data?.errors) ? data.errors : [t('error.network')] });
            return;
          }
          setApplyState({ stage: 'restarting' });
          runPolling();
        } catch (err) {
          setApplyState({
            stage: 'preflightFailed',
            errors: err?.networkError === true ? [t('error.network')]
              : Array.isArray(err?.errors) && err.errors.length > 0 ? err.errors
              : [String(err?.message ?? err)],
          });
        }
      };

      const retryPolling = () => {
        setApplyState({ stage: 'restarting' });
        runPolling();
      };

      // ---- 分支渲染 ----
      if (loadState.stage === 'loading') return h(BusyPanel, { t });
      if (loadState.stage === 'unconfigured') return h(UnconfiguredPanel, { t });
      if (loadState.stage === 'error') return h(ErrorPanel, { t, message: loadState.message, onReload: () => { void refresh(); } });

      const item = draft.rosters[selIndex];

      const saveErrors = saveState.stage === 'fail' && Array.isArray(saveState.errors) && saveState.errors.length > 0
        ? h('div', { className: S.errorPanel }, saveState.errors.join('\n'))
        : null;
      const saveWarnings = Array.isArray(saveState.warnings) && saveState.warnings.length > 0
        ? h('div', { className: S.warnPanel }, `${t('save.warnings')}:\n${saveState.warnings.join('\n')}`)
        : null;
      const preflightErrors = applyState.stage === 'preflightFailed'
        ? h('div', { className: S.panelStack },
            h('div', { className: S.cardTitle }, t('apply.preflightFailed')),
            h('div', { className: S.errorPanel }, applyState.errors.join('\n')))
        : null;

      return h('div', { className: S.page },
        h('style', null, CSS_TEXT),
        saveErrors !== null || saveWarnings !== null
          ? h('div', { className: S.panelStack }, saveErrors, saveWarnings)
          : null,
        preflightErrors,
        h('div', { className: S.main },
          h('div', { className: S.listCol },
            h('div', { className: S.listHead },
              h('div', { className: S.listTitle }, t('roster.listTitle')),
              saved !== null && saved.applied === true
                ? h('span', { className: `${S.tag} ${S.tagApplied}`, title: t('roster.appliedHint') }, t('roster.tagApplied'))
                : saved !== null && saved.applied === false
                  ? h('span', { className: `${S.tag} ${S.tagPending}`, title: t('roster.pendingChangesHint') }, t('roster.pendingChanges'))
                  : null),
            draft.rosters.length === 0 ? h('div', { className: S.muted }, t('roster.empty')) : null,
            draft.rosters.map((entry, index) => {
              const state = rowStateOf(entry);
              return h('div', {
                key: index,
                className: index === selIndex ? `${S.row} ${S.rowActive}` : S.row,
                onClick: () => setSelected(index),
                role: 'button',
                tabIndex: 0,
                onKeyDown: (e) => { if (e.key === 'Enter' || e.key === ' ') setSelected(index); },
              },
                h('div', { className: S.rowText },
                  h('div', { className: S.rowName }, entry.name !== '' ? entry.name : '—'),
                  h('div', { className: S.rowId }, entry.id !== '' ? entry.id : '—')),
                state.isApplied || state.isDefault || state.unsaved
                  ? h('div', { className: S.rowTags },
                      state.isApplied
                        ? h('span', { className: `${S.tag} ${S.tagApplied}`, title: t('roster.runningDefaultHint') }, t('roster.tagRunningDefault'))
                        : null,
                      state.isDefault && !state.isApplied
                        ? h('span', { className: `${S.tag} ${S.tagDefault}`, title: t('roster.pendingDefaultHint') }, t('roster.tagPendingDefault'))
                        : null,
                      state.unsaved ? h('span', { className: `${S.tag} ${S.tagUnsaved}` }, t('roster.tagUnsaved')) : null)
                  : null,
                h('div', { className: S.rowActions },
                  h('button', {
                    className: S.copyBtn,
                    title: t('roster.copy'),
                    onClick: (e) => { e.stopPropagation(); copyRoster(index); },
                  }, t('roster.copy')),
                  h('button', {
                    className: S.linkBtn,
                    title: t('roster.delete'),
                    onClick: (e) => { e.stopPropagation(); setDeleteTarget(index); },
                  }, t('roster.delete'))));
            }),
            h(Button, { onClick: addRoster }, t('roster.new'))),
          item === undefined
            ? h('div', { className: S.detailCol },
                h('div', { className: S.card },
                  h('div', { className: S.cardTitle }, t('roster.emptyTitle')),
                  h('div', { className: S.muted }, t('roster.emptyDesc')),
                  initError !== null ? h('div', { className: S.errorPanel }, initError) : null,
                  h('div', { className: S.toolbar },
                    h(Button, { kind: 'primary', onClick: () => { void createFromSeed(); } }, t('roster.fromSeed')),
                    h(Button, { onClick: addRoster }, t('roster.new')),
                    h(Button, { disabled: initBusy, onClick: () => { void initFiles(); } }, t('roster.init')))))
            : h('div', { className: S.detailCol },
            h('div', { className: S.card },
              h('div', { className: S.cardTitle }, t('roster.metaTitle')),
              h('div', { className: S.metaRow },
                h('div', { className: S.field },
                  h('label', { className: S.fieldLabel }, t('roster.id')),
                  h(TextInput, {
                    value: item.id,
                    title: t('roster.idHint'),
                    onChange: v => patchRoster(selIndex, { id: v }),
                    ariaLabel: t('roster.id'),
                  })),
                h('div', { className: S.field },
                  h('label', { className: S.fieldLabel }, t('roster.name')),
                  h(TextInput, { value: item.name, onChange: v => patchRoster(selIndex, { name: v }), ariaLabel: t('roster.name') })),
                h('div', { className: S.field },
                  h('label', { className: S.fieldLabel }, t('roster.order')),
                  h(NumberInput, { value: item.order, onChange: n => patchRoster(selIndex, { order: n }), ariaLabel: t('roster.order') }))),
                h('div', { className: S.field },
                  h('label', { className: S.fieldLabel }, t('roster.defaultLabel')),
                  h('div', { className: S.childRow },
                    draft.default === item.id && item.id !== ''
                      ? (runningDefault !== null && runningDefault === item.id
                          ? h('span', { className: `${S.tag} ${S.tagApplied}` }, t('roster.tagRunningDefault'))
                          : h('span', { className: `${S.tag} ${S.tagDefault}` }, t('roster.tagPendingDefault')))
                      : h(Button, { disabled: item.id === '', onClick: () => setDefault(selIndex) }, t('roster.setDefault')),
                    h('span', { className: S.muted }, t('roster.defaultHint')))),
              h('div', { className: S.field },
                h('label', { className: S.fieldLabel }, t('roster.planMode')),
                h('div', { className: S.childRow },
                  h('input', {
                    type: 'checkbox',
                    role: 'switch',
                    checked: item.planMode === true,
                    'aria-checked': item.planMode === true,
                    'aria-label': t('roster.planMode'),
                    onChange: (e) => { patchRoster(selIndex, { planMode: e.target.checked }); },
                  }),
                  h('span', { className: S.inputNote }, t('roster.planModeHint')))),
              h('div', { className: S.field },
                h('label', { className: S.fieldLabel }, t('roster.leadRules')),
                h(LeadRulesInput, {
                  key: `roster-${selIndex}`,
                  value: item.leadRules,
                  placeholder: t('roster.leadRulesHint'),
                  ariaLabel: t('roster.leadRules'),
                  onCommit: (text) => { patchRoster(selIndex, { leadRules: text.split('\n') }); },
                }))),
            h('div', { className: `${S.card} ${S.cardFlex}` },
              h('div', { className: S.titleRow },
                h('div', { className: S.cardTitle }, t('roles.title')),
                catalogState.stage === 'fallback' ? h('div', { className: S.noticeWarn }, t('catalog.fallback')) : null),
              h('div', { className: S.field },
                h('label', { className: S.fieldLabel }, t('child.label')),
                h('div', { className: S.childRow, title: t('child.hint') },
                  h('span', { className: S.muted }, draft.childPreset === '' ? t('child.sameAsMain') : draft.childPreset),
                  h(Button, { onClick: () => setChildAdvanced((v) => !v) }, t('child.advanced'))),
                childAdvanced ? h(Select, {
                  value: draft.childPreset,
                  options: presets.map(id => ({ value: id, label: id, title: id })),
                  placeholder: t('child.sameAsMain'),
                  title: t('child.hint'),
                  onChange: v => patchTopLevel('childPreset', v),
                  ariaLabel: t('child.label'),
                }) : null),
              h('table', { className: S.rolesTable },
                h('thead', null, h('tr', null,
                  h('th', { style: { width: 110 } }, t('roles.colName')),
                  h('th', null, t('roles.colDescription')),
                  h('th', { style: { width: 54 } }, t('roles.colWrites')),
                  h('th', { style: { width: 150 } }, t('roles.colProvider')),
                  h('th', { style: { width: 200 } }, t('roles.colModel')),
                  h('th', { style: { width: 110 } }, t('roles.colEffort')),
                  h('th', { style: { width: 48 } }, ''))),
                h('tbody', null, item.roles.map((role, roleIndex) => h('tr', { key: roleIndex },
                  h('td', null, h(TextInput, { value: role.name, onChange: v => patchRole(selIndex, roleIndex, { name: v }), ariaLabel: t('roles.colName') })),
                  h('td', null, h(TextInput, { value: role.description, onChange: v => patchRole(selIndex, roleIndex, { description: v }), ariaLabel: t('roles.colDescription') })),
                  h('td', null, h('input', {
                    type: 'checkbox',
                    checked: role.writes === true,
                    'aria-label': t('roles.colWrites'),
                    onChange: (e) => { patchRole(selIndex, roleIndex, { writes: e.target.checked }); },
                  })),
                  h('td', null, h(CatalogField, { kind: 'provider', row: role, catalogState, onPatch: patch => patchRole(selIndex, roleIndex, patch), label: t('roles.colProvider'), placeholder: t('roles.modelPlaceholder') })),
                  h('td', null, h(CatalogField, { kind: 'model', row: role, catalogState, onPatch: patch => patchRole(selIndex, roleIndex, patch), label: t('roles.colModel'), placeholder: t('roles.modelPlaceholder') })),
                  h('td', null, h(CatalogField, { kind: 'effort', row: role, catalogState, onPatch: patch => patchRole(selIndex, roleIndex, patch), label: t('roles.colEffort'), placeholder: t('roles.modelPlaceholder') })),
                  h('td', null, h(Button, { title: t('roles.delete'), onClick: () => removeRole(selIndex, roleIndex) }, '×')))))),
              h('div', null, h(Button, { onClick: () => addRole(selIndex) }, t('roles.add')))),
            h('div', { className: `${S.toolbar} ${S.toolbarBottom}` },
              h(Button, { kind: 'primary', disabled: saving, onClick: () => { void doSave(); } },
                saving ? t('toolbar.saving') : t('toolbar.save')),
              h(Button, { disabled: !canApply || applyBusy, title: canApply ? undefined : applyBlockedTitle, onClick: () => { void startApply(); } },
                applyBusy ? t('toolbar.applying') : t('toolbar.apply')),
              canApply || applyBusy
                ? null
                : h('span', { className: applyUpToDate ? S.muted : S.noticeWarn }, applyBlockedTitle),
              lightIssues.length > 0
                ? h('span', { className: S.noticeWarn, title: lightIssues.join('\n') }, `${t('light.precheck')}: ${lightIssues.length}`)
                : null),
            )),
        h('div', { className: S.statusBar },
          h('span', { className: S.statusItem },
            h('span', { className: draftDirty ? `${S.dot} ${S.dotDirty}` : `${S.dot} ${S.dotClean}` }),
            draftDirty ? t('dirty.true') : t('dirty.false')),
          h('span', { className: S.statusItem }, `${t('status.lastSave')}: ${
            saveState.stage === 'ok' ? `${t('save.saved')} · ${saveState.changed ? t('save.changedTrue') : t('save.changedFalse')}`
              : saveState.stage === 'fail' ? t('save.failed')
              : saveState.stage === 'busy' ? t('toolbar.saving')
              : '—'}`),
          h('span', { className: S.statusItem }, `${t('status.paths')}: rosterPath · templatePath · patchPath`)),
        // 确认重启弹窗：写入摘要 + 未知会话计数 + 中断提醒
        applyState.stage === 'confirm' ? h(Modal, {
          title: t('apply.confirmTitle'),
          footer: [
            h(Button, { key: 'cancel', onClick: () => setApplyState({ stage: 'idle' }) }, t('apply.cancel')),
            h(Button, { key: 'ok', kind: 'primary', onClick: () => { void confirmApply(); } }, t('apply.confirm')),
          ],
        },
          h('div', { className: S.cardTitle }, t('apply.summary')),
          h('div', { className: S.summary },
            h('div', { className: S.summaryLine }, `${t('roster.defaultLabel')}: ${
              (() => {
                const active = draft.rosters.find(entry => entry.id === draft.default);
                if (active === undefined) return '—';
                return `${active.name !== '' ? active.name : '—'} (${active.id !== '' ? active.id : '—'})`;
              })()
            }`),
            h('div', { className: S.summaryLine }, `${t('apply.rosterCount')}: ${draft.rosters.length}`),
            draft.rosters.map((entry, index) => h('div', { className: S.summaryLine, key: `roster-${index}` },
              `${entry.id !== '' ? entry.id : '—'}: ${entry.roles.length} ${t('apply.roleUnit')}`))),
          h('div', null, `${t('apply.sessions')}: ${unknownOf(applyState.gate?.sessions)}`),
          h('div', null, `${t('apply.subagents')}: ${unknownOf(applyState.gate?.subagents)}`),
          h('div', { className: S.noticeWarn }, t('apply.interruptNotice'))) : null,
        // 删除 roster 的小确认弹窗
        deleteTarget !== null ? h(Modal, {
          title: t('confirm.deleteTitle'),
          footer: [
            h(Button, { key: 'cancel', onClick: () => setDeleteTarget(null) }, t('confirm.cancel')),
            h(Button, { key: 'ok', kind: 'danger', onClick: () => { removeRoster(deleteTarget); setDeleteTarget(null); } }, t('confirm.ok')),
          ],
        }, h('div', null, t('confirm.deleteBody'))) : null,
        // 重启中 / 超时：全屏覆盖层（页面根内渲染，不碰 body）
        applyState.stage === 'restarting' || applyState.stage === 'timeout' ? h('div', { className: S.overlay },
          applyState.stage === 'restarting' ? h('div', { className: S.spin }) : null,
          h('div', null, applyState.stage === 'restarting' ? t('apply.restarting') : t('apply.timeout')),
          applyState.stage === 'timeout' ? h(Button, { onClick: retryPolling }, t('apply.retry')) : null) : null,
        toast !== null ? h('div', { className: S.toast }, toast) : null);
    }

    return {
      inject: ['slots', 'layout', 'locale', 'remote', 'remote.models'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh: ROSTER_ZH, en: ROSTER_EN }), 'dsh-roster: dictionaries');
        const t = ctx.locale.bind(NS);
        const api = {
          read: () => post(ROUTE.read),
          save: (roster) => post(ROUTE.save, { roster }),
          preflight: () => post(ROUTE.preflight),
          seed: () => post(ROUTE.seed),
          init: () => post(ROUTE.init, {}),
          apply: () => post(ROUTE.apply),
          consumeApplied: () => post(ROUTE.consumeApplied),
          catalog: async () => {
            try {
              const out = await ctx.remote.models.catalog();
              if (out !== null && typeof out === 'object' && out.ok === true
                && out.value !== null && typeof out.value === 'object' && Array.isArray(out.value.groups)) {
                return out.value;
              }
              return null;
            } catch {
              return null;
            }
          },
        };
        ctx.effect(() => ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: PAGE_ID,
          order: 0,
          label: () => t('panel'),
          locale: NS,
        }, PanelIcon)), 'dsh-roster: sidebar entry');
        ctx.effect(() => ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: PAGE_ID,
          locale: NS,
          inject: () => ({ t, api }),
        }, PageBoundary)), 'dsh-roster: page');
      },
    };
  },
});
