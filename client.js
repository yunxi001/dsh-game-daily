window.__ModuleLoader__.load({
  id: 'dsh-game-daily',
  factory: (require) => {
    const React = require('react');
    const h = React.createElement;
    const NS = 'gameDaily.settings';

    const dictionaries = {
      zh: {
        linkedTitle: '联动日常 · 先星铁后原神',
        linkedHint: '只有星铁完整运行成功并确认清理完成，才启动原神当前选中的一条龙。保存不注册任务。',
        linkedEnable: '启用联动排班', linkedSave: '保存联动设置', linkedRegister: '确认并应用排班', linkedRun: '确认并真实运行一次', linkedStop: '停止并清理本轮',
        linkedPrepare: '准备项（仅对明确清单生效）', linkedServices: '服务名，每行一项；可选项以 ? 开头', linkedPrograms: '程序完整 exe 路径，每行一项；可选项以 ? 开头',
        linkedPower: '检查并设置高性能', linkedSleep: '检查并设置插电不关屏、不睡眠', linkedDim: '保存亮度并调暗，结束后恢复', linkedBrightness: '目标亮度（0–100）',
        linkedRecovery: '亮度仅在仍为本轮设置值时恢复；电源、已停服务和程序保持改变。程序只尝试正常关闭，无法退出则按关键项规则中止。',
        linkedSr: '星铁超时（分钟）', linkedGenshin: '原神超时（分钟）', linkedOuter: '外层时限（分钟）', linkedConflict: '独立排班冲突', linkedNoConflict: '未发现已知独立排班冲突（不覆盖其他任务）',
        linkedConfirm: '此操作将真实启动游戏或修改 Windows 排班，并按下列清单准备系统。请核对：', linkedSaveFirst: '请先保存联动设置再执行', linkedSaved: '联动配置已保存，尚未应用排班', linkedResult: '最近联动结果', linkedRegistration: '排班注册结果',
        linkedFinishing: '等待 BetterGI 完成收工并退出',
        linkedAi: 'AI 值守与报告',
        linkedAiProvider: 'DSH 模型服务 ID', linkedAiModel: '模型 ID', linkedAiDefault: '使用当前 DSH 默认模型',
        linkedAiConsent: '所选模型服务会收到本轮编号、阶段、结果、清理与恢复状态。日志、截图、路径和凭据不会发送。实时值守需要 DSH 桌面端保持运行。',
        linkedAiPolicy: 'AI 或投递失败会在此显示，可手动重试。游戏按控制器的原有门禁运行。',
        linkedAiReport: 'AI 生成状态', linkedAiDelivery: '最终报告投递', linkedAiRetry: '重试此阶段报告', linkedAiRetryDone: '重试请求已处理，请查看状态',
        linkedAiOpen: '打开汇报会话', linkedAiRetrospective: '阶段回顾', linkedAiSr: '星铁阶段观察', linkedAiGenshin: '原神阶段观察', linkedAiFinal: '最终 AI 报告',
        linkedAiPending: '待处理', linkedAiGenerating: '生成中或上次生成中断', linkedAiSending: '投递中或上次投递中断', linkedAiReady: '已生成', linkedAiWaiting: '待生成报告', linkedAiFailed: '失败', linkedAiDelivered: '已确认写入 DSH 会话', linkedAiNoEvidence: '同轮证据未核实',
        linkedProcessHelp: '进程清理与中断恢复',
        linkedJobClose: '最后一个联动进程容器句柄关闭时，Windows 会结束容器内全部进程，包括游戏工具在容器内启动的辅助程序。容器外进程可能需要人工核对。',
        linkedIdentityReview: '若上次启动在身份确认前中断，请先暂停联动排班。在任务管理器「详细信息」和工具界面中核对上次的游戏、助手、启动器及辅助程序，再比对运行记录中的进程路径与启动时间。保留待恢复记录交给维护者核对。',
        nav: '游戏日常',
        title: '游戏日常',
        subtitle: '为每个游戏设定每日自动执行时间，到点自动跑日常，跑完向你汇报。',
        heroOn: '代理日常',
        heroOff: '代理日常',
        offHint: '默认关闭。打开后才会出现排班与执行设置；所有改动点「保存并应用」才生效。',
        enable: '开启代理',
        enabled: '已开启',
        disabled: '已关闭',
        tabPaused: '暂停',
        sectionSchedule: '排班',
        sectionRun: '执行',
        sectionDeps: '依赖体检',
        sectionRuns: '最近运行',
        mode: '模式',
        modeReal: '真实执行',
        modeDry: '演练（只看不点）',
        time: '每天时间',
        weekdays: '执行日',
        weekdaysDaily: '每天',
        weekdaysCustom: '指定星期',
        catchUp: '错过补跑（开机后补一次）',
        foregroundGuard: '前台守护（游戏被抢走时自动拉回）',
        autoExitNote: '真实模式：本轮结束后自动关闭游戏；下一款开始前会先确保上一款已经退出。',
        timeout: '超时（分钟）',
        gamePath: '游戏路径（可选）',
        saveApply: '保存并应用',
        saving: '正在应用…',
        disable: '关闭全部代理',
        runNow: '立即运行一次',
        running: '运行中',
        stop: '停止',
        refreshProbe: '重新体检',
        probeLoading: '体检中…',
        nextRun: '下次运行',
        taskState: '任务状态',
        noTask: '尚未创建计划任务',
        lastRun: '最近一次',
        noRuns: '还没有运行记录',
        viewReport: '查看报告',
        close: '关闭',
        fix: '让 DSH 修这个',
        fixing: '处理中…',
        fixed: '已打开修复会话，回到这里点「重新体检」。',
        bettergiMcpDownloaded: 'bettergi-mcp 就绪（插件自带，未联网）。',
        skillInstalled: 'bettergi-control 技能已安装（插件自带，未联网）。',
        mcpRegistered: 'bettergi MCP 已写入当前 profile，重启 DSH 后生效。',
        installingZzz: '正在下载并安装一条龙（首次要下源码 + Python 依赖，可能几分钟，请别关页面）…',
        zzzInstalled: '一条龙已安装。下一步：点「启动一条龙后端」。',
        zzzServerStarting: '正在启动一条龙后端，弹 UAC 时请点允许…',
        applied: '已保存并提交注册；弹 UAC 时请点允许。',
        saved: '已保存',
        dirty: '有改动，待应用',
        pausedNote: '绝区零的键鼠注入被 ACE 拦截，本插件只保留占位，暂不提供自动代理。',
        statusOk: '就绪',
        statusWarn: '可用但有风险',
        statusMissing: '缺失',
        blocker: '阻断',
        reportTitle: '运行报告',
        loading: '加载中…',
        reportNone: '这一轮没有报告文件。',
        reportSession: '跑完后在「本游戏」固定的汇报会话里追加结果（不再每轮新建）',
        runHint: '立即运行使用已保存的设置；改完排班记得先「保存并应用」。',
        error: '出错了',
        taskRegistered: '计划任务已注册',
        taskMissing: '计划任务未注册',
        versionLabel: '版本',
        updateFound: '发现新版本',
        updateBody: '远程 v{latest} · 当前 v{current}',
        updateNow: '立即更新',
        updateLater: '稍后',
        updateNotes: '查看更新说明',
        updateChecking: '检查更新…',
        updateRunning: '正在更新…',
        updateDone: '已更新到 v{version}，重启 DSH 后生效',
        updateIsLatest: '已是最新版本',
        updateFailed: '检查更新失败',
        updateRestartHint: '更新完成后需要重启 DSH 桌面端才能加载新代码。',
      },
      en: {
        linkedTitle: 'Linked daily · Star Rail → Genshin',
        linkedHint: 'Genshin uses the currently selected One Dragon only after a successful full Star Rail run and verified cleanup. Saving does not register a task.',
        linkedEnable: 'Enable linked schedule', linkedSave: 'Save linked settings', linkedRegister: 'Confirm and apply schedule', linkedRun: 'Confirm and run real games', linkedStop: 'Stop and clean up this run',
        linkedPrepare: 'Preparation (explicit allowlist only)', linkedServices: 'Exact service names, one per line; prefix optional items with ?', linkedPrograms: 'Full exe paths, one per line; prefix optional items with ?',
        linkedPower: 'Check and set high performance', linkedSleep: 'Check and disable AC display/sleep timeout', linkedDim: 'Save, dim and restore brightness', linkedBrightness: 'Target brightness (0–100)',
        linkedRecovery: 'Restore brightness only if it still matches the applied value. Power, stopped services and programs stay changed. Programs receive a normal close request only.',
        linkedSr: 'Star Rail timeout (min)', linkedGenshin: 'Genshin timeout (min)', linkedOuter: 'Outer limit (min)', linkedConflict: 'Independent schedule conflict', linkedNoConflict: 'No known independent schedule conflict (other tasks are kept)',
        linkedConfirm: 'This will run real games or change Windows scheduling and prepare the system using the following settings. Review:', linkedSaveFirst: 'Save linked settings first', linkedSaved: 'Linked settings saved; schedule not applied', linkedResult: 'Latest linked result', linkedRegistration: 'Schedule registration result',
        linkedFinishing: 'Waiting for BetterGI to finish and exit',
        linkedAi: 'AI monitoring and reports',
        linkedAiProvider: 'DSH provider ID', linkedAiModel: 'Model ID', linkedAiDefault: 'Use the current DSH default model',
        linkedAiConsent: 'The selected provider receives the current run ID, stages, outcomes, cleanup and restoration status. Logs, screenshots, paths and credentials are excluded. Keep DSH Desktop running for live monitoring.',
        linkedAiPolicy: 'AI and delivery errors appear here and can be retried manually. The controller’s game gates still apply.',
        linkedAiReport: 'Generation status', linkedAiDelivery: 'Final report delivery', linkedAiRetry: 'Retry this report', linkedAiRetryDone: 'Retry processed. See the updated status.',
        linkedAiOpen: 'Open report conversation', linkedAiRetrospective: 'Retrospective', linkedAiSr: 'Star Rail observation', linkedAiGenshin: 'Genshin observation', linkedAiFinal: 'Final AI report',
        linkedAiPending: 'Pending', linkedAiGenerating: 'Generating or previously interrupted', linkedAiSending: 'Sending or previously interrupted', linkedAiReady: 'Generated', linkedAiWaiting: 'Waiting for generation', linkedAiFailed: 'Failed', linkedAiDelivered: 'Persisted to DSH conversation', linkedAiNoEvidence: 'Same-run evidence unverified',
        linkedProcessHelp: 'Process cleanup and recovery',
        linkedJobClose: 'When the last handle to the linked run’s job object closes, Windows ends every process in it, including helpers started by the game tools. Processes outside the job may need a manual check.',
        linkedIdentityReview: 'If the previous launch stopped before process identities were verified, pause the linked schedule. In Task Manager and the game tools, check the previous run’s games, tools, launchers, and helpers against the paths and start times in the run record. Keep the pending recovery record for review.',
        nav: 'Game Daily',
        title: 'Game Daily',
        subtitle: 'Schedule each game’s daily run; the run happens automatically and reports back.',
        heroOn: 'Game daily proxy',
        heroOff: 'Game daily proxy',
        offHint: 'Off by default. Turning it on reveals scheduling and execution settings; press Save & apply to commit.',
        enable: 'Enable proxy',
        enabled: 'Enabled',
        disabled: 'Disabled',
        tabPaused: 'Paused',
        sectionSchedule: 'Schedule',
        sectionRun: 'Execution',
        sectionDeps: 'Dependencies',
        sectionRuns: 'Recent runs',
        mode: 'Mode',
        modeReal: 'Real',
        modeDry: 'Dry run (no clicks)',
        time: 'Time',
        weekdays: 'Days',
        weekdaysDaily: 'Every day',
        weekdaysCustom: 'Selected days',
        catchUp: 'Catch up after boot',
        foregroundGuard: 'Foreground guard (pull the game back)',
        autoExitNote: 'Real mode: the game is closed after each run, and the previous game is closed before the next one starts.',
        timeout: 'Timeout (min)',
        gamePath: 'Game path (optional)',
        saveApply: 'Save & apply',
        saving: 'Applying…',
        disable: 'Disable all',
        runNow: 'Run now',
        running: 'Running',
        stop: 'Stop',
        refreshProbe: 'Re-check',
        probeLoading: 'Checking…',
        nextRun: 'Next run',
        taskState: 'Task state',
        noTask: 'No scheduled task yet',
        lastRun: 'Last run',
        noRuns: 'No runs yet',
        viewReport: 'View report',
        close: 'Close',
        fix: 'Let DSH fix it',
        fixing: 'Working…',
        fixed: 'Fix session opened. Come back and re-check.',
        bettergiMcpDownloaded: 'bettergi-mcp ready (bundled with the plugin, no network).',
        skillInstalled: 'bettergi-control skill installed (bundled, no network).',
        mcpRegistered: 'bettergi MCP written into the current profile; restart DSH to load it.',
        installingZzz: 'Installing OneDragon (source + Python deps, may take minutes — keep this page open)…',
        zzzInstalled: 'OneDragon installed. Next: start the backend.',
        zzzServerStarting: 'Starting the OneDragon backend; accept the UAC prompt if it appears…',
        applied: 'Saved and registration started; approve the UAC prompt if shown.',
        saved: 'Saved',
        dirty: 'Unsaved changes',
        pausedNote: 'Zenless Zone Zero blocks synthetic input (ACE). Placeholder only.',
        statusOk: 'Ready',
        statusWarn: 'Warnings',
        statusMissing: 'Missing',
        blocker: 'Blocker',
        reportTitle: 'Run report',
        loading: 'Loading…',
        reportNone: 'This run has no report file.',
        reportSession: 'Append each run to this game’s fixed report session (no new session per run)',
        runHint: 'Run now uses saved settings; press Save & apply after editing the schedule.',
        error: 'Error',
        taskRegistered: 'Task registered',
        taskMissing: 'Task missing',
        versionLabel: 'Version',
        updateFound: 'Update available',
        updateBody: 'Remote v{latest} · current v{current}',
        updateNow: 'Update now',
        updateLater: 'Later',
        updateNotes: 'Release notes',
        updateChecking: 'Checking…',
        updateRunning: 'Updating…',
        updateDone: 'Updated to v{version}. Restart DSH to load it.',
        updateIsLatest: 'You are on the latest version',
        updateFailed: 'Update check failed',
        updateRestartHint: 'Restart the DSH desktop app after updating to load the new code.',
      },
    };

    const CSS = [
      '.gd-wrap{display:flex;flex-direction:column;gap:14px;color:var(--dsw-alias-label-primary,inherit)}',
      '.gd-tabs{display:flex;gap:8px;flex-wrap:wrap;border-bottom:1px solid var(--dsw-alias-border-l2,#8883);padding-bottom:8px}',
      '.gd-tab{appearance:none;border:1px solid transparent;background:transparent;color:var(--dsw-alias-label-secondary,inherit);padding:6px 14px;border-radius:8px;cursor:pointer;font-size:13px}',
      '.gd-tab:hover{background:var(--dsw-alias-interactive-bg-hover,#8881)}',
      '.gd-tab[data-active="1"]{background:var(--dsw-alias-bg-overlay,#8882);border-color:var(--dsw-alias-border-l2,#8883);color:var(--dsw-alias-label-primary,inherit);font-weight:600}',
      '.gd-tab[data-disabled="1"]{opacity:.45;cursor:not-allowed}',
      '.gd-card{border:1px solid var(--dsw-alias-border-l2,#8883);border-radius:12px;padding:14px 16px;background:var(--dsw-alias-bg-overlay,#8881);display:flex;flex-direction:column;gap:12px}',
      '.gd-hero{display:flex;align-items:center;justify-content:space-between;gap:12px}',
      '.gd-hero h3{margin:0;font-size:15px}',
      '.gd-sub{color:var(--dsw-alias-label-tertiary,inherit);font-size:12.5px;line-height:1.5}',
      '.gd-switch{appearance:none;border:none;border-radius:999px;width:44px;height:24px;position:relative;cursor:pointer;background:#8885;transition:background .15s}',
      '.gd-switch[data-on="1"]{background:#3b82f6}',
      '.gd-switch::after{content:"";position:absolute;top:2px;left:2px;width:20px;height:20px;border-radius:50%;background:#fff;transition:left .15s}',
      '.gd-switch[data-on="1"]::after{left:22px}',
      '.gd-btn{appearance:none;border:1px solid var(--dsw-alias-border-l2,#8884);background:var(--dsw-alias-bg-overlay,#8881);color:var(--dsw-alias-label-primary,inherit);padding:6px 12px;border-radius:8px;cursor:pointer;font-size:13px}',
      '.gd-btn:hover{background:var(--dsw-alias-interactive-bg-hover,#8882)}',
      '.gd-btn[data-primary="1"]{background:#2563eb;border-color:#2563eb;color:#fff;font-weight:600}',
      '.gd-btn[disabled]{opacity:.5;cursor:not-allowed}',
      '.gd-btn[data-danger="1"]{color:#dc2626;border-color:#dc262655}',
      '.gd-row{display:flex;gap:10px;align-items:center;flex-wrap:wrap}',
      '.gd-field{display:flex;flex-direction:column;gap:4px;min-width:120px}',
      '.gd-field label{font-size:12px;color:var(--dsw-alias-label-tertiary,inherit)}',
      '.gd-input,select.gd-input{background:transparent;border:1px solid var(--dsw-alias-border-l2,#8884);border-radius:8px;padding:6px 8px;color:inherit;font-size:13px;min-width:90px}',
      '.gd-day{appearance:none;border:1px solid var(--dsw-alias-border-l2,#8884);background:transparent;color:inherit;border-radius:6px;width:30px;height:28px;cursor:pointer;font-size:12px}',
      '.gd-day[data-on="1"]{background:#2563eb;border-color:#2563eb;color:#fff}',
      '.gd-chip{display:inline-flex;align-items:center;gap:6px;font-size:12px;color:var(--dsw-alias-label-secondary,inherit)}',
      '.gd-badge{display:inline-flex;align-items:center;gap:4px;font-size:11.5px;padding:2px 8px;border-radius:999px;border:1px solid var(--dsw-alias-border-l2,#8884)}',
      '.gd-badge[data-tone="ok"]{color:#16a34a;border-color:#16a34a55}',
      '.gd-badge[data-tone="warn"]{color:#d97706;border-color:#d9770655}',
      '.gd-badge[data-tone="missing"]{color:#dc2626;border-color:#dc262655}',
      '.gd-check{border:1px solid var(--dsw-alias-border-l2,#8883);border-radius:10px;padding:10px 12px;display:flex;flex-direction:column;gap:6px}',
      '.gd-check-head{display:flex;align-items:center;gap:8px;justify-content:space-between}',
      '.gd-detail{font-size:12px;color:var(--dsw-alias-label-tertiary,inherit);white-space:pre-wrap;word-break:break-all;line-height:1.5}',
      '.gd-runs{display:flex;flex-direction:column;gap:6px}',
      '.gd-run{display:flex;gap:10px;align-items:center;justify-content:space-between;border-bottom:1px dashed var(--dsw-alias-border-l2,#8883);padding:6px 0;font-size:12.5px}',
      '.gd-modal{position:fixed;inset:0;background:#0008;display:flex;align-items:center;justify-content:center;z-index:60;padding:24px}',
      '.gd-modal-body{background:var(--dsw-alias-bg-overlay,#1b1b1f);border:1px solid var(--dsw-alias-border-l2,#8884);border-radius:12px;max-width:820px;width:100%;max-height:80vh;overflow:auto;padding:16px;display:flex;flex-direction:column;gap:10px}',
      '.gd-pre{margin:0;font-size:11.5px;line-height:1.5;white-space:pre-wrap;word-break:break-word;background:#0004;border-radius:8px;padding:10px;max-height:44vh;overflow:auto}',
      '.gd-note{font-size:12px;color:var(--dsw-alias-label-secondary,inherit)}',
      '.gd-hint{font-size:12px;color:#d97706}',
      '.gd-section-title{font-size:13px;font-weight:600;margin:0 0 2px}',
      '.gd-empty{font-size:12.5px;color:var(--dsw-alias-label-tertiary,inherit)}',
      '.gd-update{border:1px solid var(--dsw-alias-border-l2,#8883);border-radius:10px;padding:10px 14px;display:flex;flex-direction:column;gap:6px;background:var(--dsw-alias-bg-overlay,#8881)}',
      '.gd-update[data-tone="warn"]{border-color:#d9770666;background:#d9770612}',
      '.gd-update-head{display:flex;align-items:center;gap:8px;justify-content:space-between;flex-wrap:wrap}',
      '.gd-update-title{font-size:13.5px;font-weight:600;margin:0}',
      '.gd-update-body{font-size:12px;margin:0;color:var(--dsw-alias-label-secondary,inherit)}',
      '.gd-update-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}',
      '.gd-version{display:flex;align-items:center;gap:8px;font-size:12px;color:var(--dsw-alias-label-tertiary,inherit)}',
      '.gd-link{appearance:none;border:0;background:none;padding:0;font:inherit;color:inherit;text-decoration:underline;cursor:pointer}',
    ].join('\n');

    const DAY_LABELS = ['一', '二', '三', '四', '五', '六', '日'];
    const STATUS_ZH = { success: '成功', partial: '部分完成', failed: '失败', aborted: '中止', timeout: '超时', unknown: '未知' };
    const STATUS_TONE = { success: 'ok', partial: 'warn', failed: 'missing', aborted: 'warn', timeout: 'warn', unknown: 'warn' };

    async function api(path, options) {
      const response = await fetch(`/api/game-daily${path}`, {
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        ...options,
      });
      const text = await response.text();
      let value = {};
      try {
        value = text ? JSON.parse(text) : {};
      } catch {
        value = { ok: false, error: text.slice(0, 300) };
      }
      if (!response.ok || value.ok === false) {
        const error = new Error(value.error || (value.note ? String(value.note) : `HTTP ${response.status}`));
        error.payload = value;
        throw error;
      }
      return value;
    }

    function settingsDraftOf(state, gameId) {
      const game = state && Array.isArray(state.games) ? state.games.find((item) => item.id === gameId) : null;
      if (!game) {
        return { enabled: false, mode: 'real', schedule: { time: '10:00', weekdays: 'daily', catchUp: true }, timeoutMin: 90, gamePath: '' };
      }
      return {
        enabled: game.enabled,
        mode: game.mode,
        schedule: { ...game.schedule },
        timeoutMin: game.timeoutMin,
        gamePath: game.gamePath || '',
      };
    }

    function Badge({ tone, children }) {
      return h('span', { className: 'gd-badge', 'data-tone': tone }, children);
    }

    function Switch({ on, onChange, label, disabled }) {
      return h('button', {
        type: 'button',
        role: 'switch',
        'aria-checked': on ? 'true' : 'false',
        'aria-label': label,
        className: 'gd-switch',
        'data-on': on ? '1' : '0',
        disabled: Boolean(disabled),
        onClick: () => onChange(!on),
      });
    }

    function ToggleRow({ label, hint, on, onChange, disabled }) {
      return h(
        'div',
        { className: 'gd-row', style: { justifyContent: 'space-between', width: '100%' } },
        h(
          'div',
          { style: { display: 'flex', flexDirection: 'column', gap: 2 } },
          h('span', { style: { fontSize: '13px' } }, label),
          hint ? h('span', { className: 'gd-detail' }, hint) : null
        ),
        h(Switch, { on, onChange, label, disabled })
      );
    }

    function Section({ title, children, right }) {
      return h(
        'div',
        { className: 'gd-check' },
        h('div', { className: 'gd-check-head' }, h('p', { className: 'gd-section-title' }, title), right || null),
        children
      );
    }

    function ReportModal({ payload, onClose, t }) {
      if (!payload) return null;
      const report = payload.report;
      return h(
        'div',
        { className: 'gd-modal', role: 'dialog', 'aria-modal': 'true', onClick: (event) => (event.target === event.currentTarget ? onClose() : null) },
        h(
          'div',
          { className: 'gd-modal-body' },
          h('div', { className: 'gd-row', style: { justifyContent: 'space-between' } },
            h('h3', { style: { margin: 0, fontSize: '15px' } }, `${t('reportTitle')} · ${payload.game} · ${payload.runId}`),
            h('button', { className: 'gd-btn', onClick: onClose }, t('close'))
          ),
          report
            ? h('pre', { className: 'gd-pre' }, JSON.stringify(report, null, 2))
            : h('p', { className: 'gd-empty' }, t('reportNone')),
          payload.stdoutTail ? h('div', null, h('div', { className: 'gd-sub' }, 'headless stdout (tail)'), h('pre', { className: 'gd-pre' }, payload.stdoutTail)) : null,
          h('div', { className: 'gd-detail' }, payload.dir)
        )
      );
    }

    function GamePanel(props) {
      const { t, game, state, draft, dirty, setField, save, disableAll, runNow, stopRun, toggleDay, refreshProbe, probe, probeLoading, busy, openReport, message, fixing } = props;
      const [reportSession, setReportSession] = React.useState(state && state.ui ? state.ui.reportSessions !== false : true);
      React.useEffect(() => {
        setReportSession(state && state.ui ? state.ui.reportSessions !== false : true);
      }, [state && state.ui && state.ui.reportSessions]);
      const [foregroundGuard, setForegroundGuard] = React.useState(state && state.ui ? state.ui.foregroundGuard !== false : true);
      React.useEffect(() => {
        setForegroundGuard(state && state.ui ? state.ui.foregroundGuard !== false : true);
      }, [state && state.ui && state.ui.foregroundGuard]);

      const paused = !game.canRun;
      const task = game.task || {};
      const runs = Array.isArray(game.runs) ? game.runs : [];
      const probeData = probe || null;
      const checks = probeData && Array.isArray(probeData.checks) ? probeData.checks : [];
      const taskNote = task.exists
        ? `${t('taskRegistered')} · ${task.state || ''}${task.nextRunTime ? ` · ${t('nextRun')} ${formatTime(task.nextRunTime)}` : ''}`
        : t('noTask');

      if (paused) {
        return h(
          'div',
          { className: 'gd-card' },
          h('div', { className: 'gd-hero' }, h('h3', null, game.title), Badge({ tone: 'warn', children: t('tabPaused') })),
          h('p', { className: 'gd-detail' }, game.note || t('pausedNote'))
        );
      }

      return h(
        'div',
        { className: 'gd-wrap' },
        h(
          'div',
          { className: 'gd-card' },
          h(
            'div',
            { className: 'gd-hero' },
            h('div', null,
              h('h3', null, game.title),
              h('p', { className: 'gd-sub' }, draft.enabled ? t('enabled') : t('disabled'))
            ),
            h('div', { className: 'gd-row' },
              dirty ? h(Badge, { tone: 'warn', children: t('dirty') }) : null,
              h(Switch, {
                on: draft.enabled,
                label: t('heroOn'),
                onChange: (next) => setField({ enabled: next }),
              })
            )
          ),
          !draft.enabled ? h('p', { className: 'gd-detail' }, t('offHint')) : null,
          draft.enabled
            ? h('div', { className: 'gd-row' },
                h('button', { className: 'gd-btn', disabled: Boolean(busy), onClick: runNow }, t('runNow')),
                game.running && game.running.running
                  ? h('button', { className: 'gd-btn', 'data-danger': '1', onClick: stopRun }, `${t('stop')} (pid ${game.running.pid})`)
                  : null,
                h('button', { className: 'gd-btn', 'data-primary': '1', disabled: Boolean(busy), onClick: save }, busy === 'apply' ? t('saving') : t('saveApply')),
                h('button', { className: 'gd-btn', 'data-danger': '1', disabled: Boolean(busy), onClick: disableAll }, t('disable'))
              )
            : h('div', { className: 'gd-row' },
                h('button', { className: 'gd-btn', 'data-primary': '1', onClick: () => setField({ enabled: true }) }, t('enable'))
              ),
          message ? h('p', { className: 'gd-note' }, message) : null,
          game.running && game.running.running ? h('p', { className: 'gd-hint' }, `${t('running')} · runId ${game.running.runId || '?'} · pid ${game.running.pid}`) : null
        ),

        draft.enabled
          ? h(
              'div',
              { className: 'gd-card' },
              h('p', { className: 'gd-section-title' }, t('sectionSchedule')),
              h(
                'div',
                { className: 'gd-row' },
                h('div', { className: 'gd-field' }, h('label', null, t('time')), h('input', {
                  className: 'gd-input',
                  type: 'time',
                  value: draft.schedule.time,
                  onChange: (event) => setField({ schedule: { ...draft.schedule, time: event.target.value } }),
                })),
                h('div', { className: 'gd-field' }, h('label', null, t('weekdays')), h('select', {
                  className: 'gd-input',
                  value: draft.schedule.weekdays === 'daily' ? 'daily' : 'custom',
                  onChange: (event) =>
                    setField({ schedule: { ...draft.schedule, weekdays: event.target.value === 'daily' ? 'daily' : [1, 2, 3, 4, 5] } }),
                }, h('option', { value: 'daily' }, t('weekdaysDaily')), h('option', { value: 'custom' }, t('weekdaysCustom')))),
                h('div', { className: 'gd-field' }, h('label', null, t('timeout')), h('input', {
                  className: 'gd-input',
                  type: 'number',
                  min: 5,
                  max: 180,
                  value: draft.timeoutMin,
                  onChange: (event) => setField({ timeoutMin: Number(event.target.value) || 0 }),
                })),
                h('div', { className: 'gd-field' }, h('label', null, t('mode')), h('select', {
                  className: 'gd-input',
                  value: draft.mode,
                  onChange: (event) => setField({ mode: event.target.value }),
                }, h('option', { value: 'real' }, t('modeReal')), h('option', { value: 'dry' }, t('modeDry'))))
              ),
              draft.schedule.weekdays !== 'daily'
                ? h('div', { className: 'gd-row' }, DAY_LABELS.map((label, index) => {
                    const day = index + 1;
                    const days = Array.isArray(draft.schedule.weekdays) ? draft.schedule.weekdays : [];
                    const on = days.includes(day);
                    return h('button', {
                      key: day,
                      className: 'gd-day',
                      'data-on': on ? '1' : '0',
                      onClick: () => toggleDay(day),
                    }, label);
                  }))
                : null,
              h(ToggleRow, {
                label: t('catchUp'),
                on: draft.schedule.catchUp !== false,
                onChange: (next) => setField({ schedule: { ...draft.schedule, catchUp: next } }),
              }),
              h(ToggleRow, {
                label: t('foregroundGuard'),
                on: foregroundGuard,
                onChange: async (next) => {
                  setForegroundGuard(next);
                  try {
                    await api('/ui', { method: 'POST', body: JSON.stringify({ foregroundGuard: next }) });
                  } catch (error) {
                    /* 下次刷新会回显真实值 */
                  }
                },
              }),
              h(ToggleRow, {
                label: t('reportSession'),
                on: reportSession,
                onChange: async (next) => {
                  setReportSession(next);
                  try {
                    await api('/ui', { method: 'POST', body: JSON.stringify({ reportSessions: next }) });
                  } catch (error) {
                    /* 下次刷新会回显真实值 */
                  }
                },
              }),
              h('p', { className: 'gd-hint' }, t('autoExitNote')),
              h('div', { className: 'gd-field' }, h('label', null, t('gamePath')),
                h('input', {
                  className: 'gd-input',
                  style: { minWidth: '320px' },
                  value: draft.gamePath,
                  placeholder: game.engine === 'bettergi' ? '留空自动探测；装了别处就填 BetterGI.exe 的完整路径' : '',
                  onChange: (event) => setField({ gamePath: event.target.value }),
                })),
              h('p', { className: 'gd-detail' }, `${t('taskState')}：${taskNote}`),
              h('p', { className: 'gd-hint' }, t('runHint'))
            )
          : null,

        h(
          'div',
          { className: 'gd-card' },
          h('div', { className: 'gd-row', style: { justifyContent: 'space-between' } },
            h('p', { className: 'gd-section-title' }, t('sectionDeps')),
            h('button', { className: 'gd-btn', disabled: probeLoading, onClick: refreshProbe }, probeLoading ? t('probeLoading') : t('refreshProbe'))
          ),
          checks.length === 0
            ? h('p', { className: 'gd-empty' }, probeLoading ? t('probeLoading') : '—')
            : checks.map((check) =>
                h('div', { key: check.id, className: 'gd-check' },
                  h('div', { className: 'gd-check-head' },
                    h('span', { className: 'gd-chip' },
                      Badge({ tone: check.status === 'ok' ? 'ok' : check.status === 'warn' ? 'warn' : 'missing', children: check.status === 'ok' ? t('statusOk') : check.status === 'warn' ? t('statusWarn') : t('statusMissing') }),
                      h('span', null, check.label),
                      check.blocker ? Badge({ tone: 'missing', children: t('blocker') }) : null
                    ),
                    check.fix ? h('button', {
                      className: 'gd-btn',
                      disabled: fixing === check.id,
                      onClick: () => props.fixDependency(check),
                    }, fixing === check.id ? t('fixing') : t('fix')) : null
                  ),
                  h('div', { className: 'gd-detail' }, check.detail || '')
                )
              )
        ),

        h(
          'div',
          { className: 'gd-card' },
          h('p', { className: 'gd-section-title' }, t('sectionRuns')),
          runs.length === 0
            ? h('p', { className: 'gd-empty' }, t('noRuns'))
            : h('div', { className: 'gd-runs' }, runs.map((run) => {
                const summary = run.summary || {};
                const label = STATUS_ZH[summary.status] || summary.status || '?';
                return h('div', { key: run.runId, className: 'gd-run' },
                  h('span', { className: 'gd-chip' },
                    Badge({ tone: STATUS_TONE[summary.status] || 'warn', children: label }),
                    h('span', null, run.runId),
                    run.meta && run.meta.trigger === 'schedule' ? h('span', { className: 'gd-detail' }, '计划任务') : null
                  ),
                  h('button', {
                    className: 'gd-btn',
                    onClick: async () => {
                      try {
                        const payload = await api(`/run?game=${encodeURIComponent(game.id)}&runId=${encodeURIComponent(run.runId)}`);
                        openReport(payload);
                      } catch (error) {
                        openReport({ game: game.id, runId: run.runId, report: null, dir: '', stdoutTail: String(error.message || error) });
                      }
                    },
                  }, t('viewReport'))
                );
              }))
        )
      );
    }

    function LinkedPanel({ t, view, reload, clientCtx }) {
      const [draft, setDraft] = React.useState(view.config);
      const [dirty, setDirty] = React.useState(false);
      const [busy, setBusy] = React.useState(false);
      const [message, setMessage] = React.useState('');
      const [serviceText, setServiceText] = React.useState('');
      const [programText, setProgramText] = React.useState('');
      React.useEffect(() => {
        if (dirty) return;
        setDraft(view.config);
        setServiceText(view.config.preparation.services.map((row) => `${row.critical ? '' : '?'}${row.name}`).join('\n'));
        setProgramText(view.config.preparation.programs.map((row) => `${row.critical ? '' : '?'}${row.path}`).join('\n'));
      }, [view.digest, dirty]);
      const change = (patch) => { setDraft((value) => ({ ...value, ...patch })); setDirty(true); setMessage(''); };
      const preparation = (patch) => change({ preparation: { ...draft.preparation, ...patch } });
      const parseLines = (text, program) => text.split(/\r?\n/).map((row) => row.trim()).filter(Boolean).map((line) => {
        const critical = !line.startsWith('?');
        const value = critical ? line : line.slice(1).trim();
        return program ? { name: value.split(/[\\/]/).pop(), path: value, critical } : { name: value, critical };
      });
      const perform = async (action) => {
        if (busy) return;
        if (action !== 'save' && action !== 'stop' && dirty) { setMessage(t('linkedSaveFirst')); return; }
        if (action === 'register' || action === 'run') {
          const jobNotice = action === 'run' || draft.enabled ? `\n\n${t('linkedJobClose')}\n\n${t('linkedAiConsent')}\n${t('linkedAiPolicy')}` : '';
          const explanation = `${t('linkedConfirm')}\n${JSON.stringify(draft, null, 2)}\n${t('linkedConflict')}: ${(view.conflicts || []).join(', ') || '—'}${jobNotice}`;
          if (!window.confirm(explanation)) return;
        }
        setBusy(true);
        try {
          const payload = action === 'save'
            ? { config: { ...draft, preparation: { ...draft.preparation, services: parseLines(serviceText), programs: parseLines(programText, true) } } }
            : action === 'stop' ? { runId: view.latest?.runId } : { digest: view.digest, confirmed: true, conflictConfirmed: true };
          const value = await api(`/linked/${action}`, { method: 'POST', body: JSON.stringify(payload) });
          if (action === 'save') setDirty(false);
          setMessage(action === 'save' ? t('linkedSaved') : value.error || value.note || `✓ ${action}`);
          await reload(true);
        } catch (error) { setMessage(error.message || String(error)); }
        finally { setBusy(false); }
      };
      const number = (label, key) => h('div', { className: 'gd-field' }, h('label', null, label), h('input', { type: 'number', min: 5, max: 1440, value: draft.timeouts[key], onChange: (event) => change({ timeouts: { ...draft.timeouts, [key]: Number(event.target.value) } }) }));
      const latest = view.latest;
      const retryAi = async (checkpoint) => {
        setBusy(true);
        try {
          await api('/linked/retry-ai', { method: 'POST', body: JSON.stringify({ runId: latest.runId, checkpoint }) });
          setMessage(t('linkedAiRetryDone'));
        } catch (error) { setMessage(error.message); }
        finally { setBusy(false); await reload(true); }
      };
      const aiRouteField = (key, label, maxLength) => h('label', null, t(label), h('input', { value: draft.ai?.[key] || '', maxLength, onChange: (event) => change({ ai: { ...draft.ai, [key]: event.target.value } }) }));
      const aiReport = view.aiReport;
      const aiStatus = (status) => t({ pending: 'linkedAiPending', generating: 'linkedAiGenerating', sending: 'linkedAiSending', ready: 'linkedAiReady', waiting: 'linkedAiWaiting', failed: 'linkedAiFailed', delivered: 'linkedAiDelivered', 'no-evidence': 'linkedAiNoEvidence' }[status] || 'linkedAiPending');
      return h('section', { className: 'gd-card', 'aria-label': t('linkedTitle') },
        h('h3', null, t('linkedTitle')), h('p', { className: 'gd-hint' }, t('linkedHint')),
        h(ToggleRow, { label: t('linkedEnable'), on: draft.enabled, onChange: (enabled) => change({ enabled }) }),
        h('div', { className: 'gd-field' }, h('label', null, t('time')), h('input', { type: 'time', value: draft.schedule.time, onChange: (event) => change({ schedule: { ...draft.schedule, time: event.target.value } }) })),
        h('div', null, [1, 2, 3, 4, 5, 6, 7].map((day) => {
          const days = draft.schedule.weekdays === 'daily' ? [1, 2, 3, 4, 5, 6, 7] : draft.schedule.weekdays;
          return h('label', { key: day, style: { marginRight: '12px' } }, h('input', { type: 'checkbox', checked: days.includes(day), onChange: () => { const next = days.includes(day) ? days.filter((value) => value !== day) : [...days, day].sort(); if (next.length) change({ schedule: { ...draft.schedule, weekdays: next.length === 7 ? 'daily' : next } }); } }), ['一', '二', '三', '四', '五', '六', '日'][day - 1]);
        })),
        h(ToggleRow, { label: t('catchUp'), on: draft.schedule.catchUp, onChange: (catchUp) => change({ schedule: { ...draft.schedule, catchUp } }) }),
        h(ToggleRow, { label: t('foregroundGuard'), on: draft.foregroundGuard, onChange: (foregroundGuard) => change({ foregroundGuard }) }),
        number(t('linkedSr'), 'sr'), number(t('linkedGenshin'), 'genshin'),
        h('p', null, `${t('linkedOuter')}: ${draft.timeouts.sr + draft.timeouts.genshin + 45}`),
        h('h4', null, t('linkedAi')),
        h('div', { className: 'gd-field' }, aiRouteField('provider', 'linkedAiProvider', 120), aiRouteField('model', 'linkedAiModel', 160)),
        view.modelSuggestion ? h('button', { className: 'gd-btn', onClick: () => change({ ai: view.modelSuggestion }) }, t('linkedAiDefault')) : null,
        h('p', { className: 'gd-hint' }, t('linkedAiConsent')),
        h('p', { className: 'gd-hint' }, t('linkedAiPolicy')),
        h('h4', null, t('linkedPrepare')),
        h('label', null, t('linkedServices'), h('textarea', { rows: 3, value: serviceText, onChange: (event) => { setServiceText(event.target.value); setDirty(true); } })),
        h('label', null, t('linkedPrograms'), h('textarea', { rows: 3, value: programText, onChange: (event) => { setProgramText(event.target.value); setDirty(true); } })),
        h(ToggleRow, { label: t('linkedPower'), on: draft.preparation.highPerformance, onChange: (highPerformance) => preparation({ highPerformance }) }),
        h(ToggleRow, { label: t('linkedSleep'), on: draft.preparation.preventSleep, onChange: (preventSleep) => preparation({ preventSleep }) }),
        h(ToggleRow, { label: t('linkedDim'), on: draft.preparation.dimBrightness, onChange: (dimBrightness) => preparation({ dimBrightness }) }),
        h('label', null, t('linkedBrightness'), h('input', { type: 'number', min: 0, max: 100, value: draft.preparation.brightness, onChange: (event) => preparation({ brightness: Number(event.target.value) }) })),
        h('p', { className: 'gd-hint' }, t('linkedRecovery')),
        h('details', null,
          h('summary', null, t('linkedProcessHelp')),
          h('p', null, t('linkedJobClose')),
          h('p', null, t('linkedIdentityReview'))
        ),
        h('p', null, view.conflicts.length ? `${t('linkedConflict')}: ${view.conflicts.join(', ')}` : t('linkedNoConflict')),
        h('p', null, `${view.task.taskName} · ${view.task.state || '—'} · ${view.task.nextRunTime || '—'}`),
        h('div', { className: 'gd-actions' }, ['save', 'register', 'run', 'stop'].map((action) => h('button', { key: action, className: 'gd-btn', disabled: busy || (action === 'stop' && latest?.status !== 'running'), onClick: () => perform(action) }, t({ save: 'linkedSave', register: 'linkedRegister', run: 'linkedRun', stop: 'linkedStop' }[action])))),
        message ? h('p', { role: 'status' }, message) : null,
        view.workerResult?.ok === false || view.launchError ? h('p', { role: 'alert' }, view.launchError?.error || view.workerResult.error) : null,
        view.registration ? h('details', null, h('summary', null, t('linkedRegistration')), h('pre', null, JSON.stringify(view.registration, null, 2))) : null,
        latest ? h('div', null, h('h4', null, t('linkedResult')), h('p', null, `${latest.status} · ${latest.phase || ''} · ${latest.error || ''}`), (latest.stages || []).map((stage) => h('p', { key: stage.game }, `${stage.game}: ${stage.status} · ${stage.phase === 'finishing' ? t('linkedFinishing') : stage.phase} · ${stage.cleanup?.ok ? '✓' : stage.cleanup ? '✗' : '…'} · ${stage.error || ''}`)), h('details', null, h('summary', null, latest.runId), h('pre', { style: { maxHeight: '400px', overflow: 'auto' } }, JSON.stringify(latest, null, 2)))) : null,
        aiReport ? h('div', { 'aria-label': t('linkedAi') },
          h('p', null, `${aiReport.route.provider} / ${aiReport.route.model}`),
          [['sr', 'linkedAiSr'], ['genshin', 'linkedAiGenshin'], ['final', 'linkedAiFinal']].map(([checkpoint, label]) => {
            const item = aiReport.items[checkpoint];
            if (!item && checkpoint !== 'final') return null;
            const canRetry = ['failed', 'generating', 'no-evidence'].includes(item?.generation) || ['failed', 'sending'].includes(item?.delivery);
            return h('section', { key: checkpoint },
              h('h4', null, t(label), item?.retrospective ? ` · ${t('linkedAiRetrospective')}` : ''),
              h('p', null, `${t('linkedAiReport')} · ${aiStatus(item?.generation)}`),
              checkpoint === 'final' ? h('p', null, `${t('linkedAiDelivery')} · ${aiStatus(item?.delivery || 'waiting')}`) : null,
              item?.error ? h('p', { role: 'alert' }, item.error) : null,
              item?.text ? h('pre', { style: { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' } }, item.text) : null,
              canRetry ? h('button', { className: 'gd-btn', disabled: busy, onClick: () => retryAi(checkpoint) }, t('linkedAiRetry')) : null,
              item?.sessionId ? h('p', null,
                typeof clientCtx?.sessions?.open === 'function' ? h('button', { className: 'gd-btn', onClick: () => clientCtx.sessions.open(item.sessionId) }, t('linkedAiOpen')) : null,
                h('code', null, item.sessionId)) : null
            );
          })
        ) : null
      );
    }

    function formatTime(value) {
      const date = new Date(value);
      if (Number.isNaN(date.getTime())) return value;
      return date.toLocaleString();
    }

    function Panel(props) {
      const { t, clientCtx } = props;
      const [state, setState] = React.useState(null);
      const [error, setError] = React.useState('');
      const [tab, setTab] = React.useState('genshin');
      const [drafts, setDrafts] = React.useState({});
      const [dirty, setDirty] = React.useState({});
      const dirtyRef = React.useRef({});
      const [probe, setProbe] = React.useState({});
      const [probeLoading, setProbeLoading] = React.useState(false);
      const [busy, setBusy] = React.useState('');
      const [fixing, setFixing] = React.useState('');
      const [message, setMessage] = React.useState('');
      const [report, setReport] = React.useState(null);
      const [update, setUpdate] = React.useState(null);
      const [updateBusy, setUpdateBusy] = React.useState('');
      const [updateHidden, setUpdateHidden] = React.useState(false);

      const checkUpdate = async (force) => {
        try {
          const value = await api(`/update${force ? '?force=1' : ''}`);
          setUpdate(value);
        } catch (err) {
          setUpdate({ ok: false, hasUpdate: false, error: String(err.message || err) });
        }
      };

      React.useEffect(() => {
        checkUpdate(false);
      }, []);

      const runUpdate = async () => {
        if (updateBusy) return;
        setUpdateBusy('update');
        setMessage('');
        try {
          const value = await api('/update', { method: 'POST', body: '{}' });
          setUpdateHidden(false);
          setMessage(t('updateDone').replace('{version}', value.to || ''));
          await checkUpdate(true);
          await load(true);
        } catch (err) {
          setMessage(`${t('error')}: ${String(err.message || err)}`);
        } finally {
          setUpdateBusy('');
        }
      };

      const load = async (silent) => {
        try {
          const value = await api('/state');
          setState(value);
          setError('');
          if (!silent) {
            setTab((current) => (value.games.some((game) => game.id === current) ? current : value.ui.lastGame || 'genshin'));
          }
          setDrafts((current) => {
            const next = { ...current };
            for (const game of value.games) {
              // 有未保存改动的游戏不被轮询覆盖（dirtyRef 是同步最新值，不能用闭包里的 dirty）。
              if (!dirtyRef.current[game.id]) next[game.id] = settingsDraftOf(value, game.id);
            }
            return next;
          });
        } catch (err) {
          setError(String(err.message || err));
        }
      };

      React.useEffect(() => {
        load(false);
        const timer = setInterval(() => load(true), 6000);
        return () => clearInterval(timer);
      }, []);

      React.useEffect(() => {
        if (!state) return;
        setDrafts((current) => (current[tab] ? current : { ...current, [tab]: settingsDraftOf(state, tab) }));
        refreshProbe(tab);
      }, [state && state.games && state.games.length, tab]);

      const refreshProbe = async (gameId) => {
        setProbeLoading(true);
        try {
          const value = await api(`/probe?games=${encodeURIComponent(gameId || tab)}`);
          setProbe((current) => ({ ...current, [gameId || tab]: value }));
        } catch (err) {
          setProbe((current) => ({ ...current, [gameId || tab]: { checks: [{ id: 'probe', label: 'probe', status: 'missing', detail: String(err.message || err) }] } }));
        } finally {
          setProbeLoading(false);
        }
      };

      const game = state && Array.isArray(state.games) ? state.games.find((item) => item.id === tab) : null;
      const draft = drafts[tab] || (state ? settingsDraftOf(state, tab) : null);

      const setField = (patch) => {
        setDrafts((current) => ({
          ...current,
          [tab]: {
            ...(current[tab] || settingsDraftOf(state, tab)),
            ...patch,
            schedule: patch.schedule ? { ...(current[tab] || settingsDraftOf(state, tab)).schedule, ...patch.schedule } : (current[tab] || settingsDraftOf(state, tab)).schedule,
          },
        }));
        setDirty((current) => ({ ...current, [tab]: true }));
        dirtyRef.current = { ...dirtyRef.current, [tab]: true };
        setMessage('');
      };

      const toggleDay = (day) => {
        const current = draft.schedule.weekdays === 'daily' ? [] : [...draft.schedule.weekdays];
        const index = current.indexOf(day);
        if (index >= 0) current.splice(index, 1);
        else current.push(day);
        current.sort((a, b) => a - b);
        setField({ schedule: { ...draft.schedule, weekdays: current } });
      };

      const selectTab = (gameId) => {
        setTab(gameId);
        setMessage('');
        api('/ui', { method: 'POST', body: JSON.stringify({ lastGame: gameId }) }).catch(() => {});
      };

      const save = async () => {
        setBusy('apply');
        setMessage('');
        try {
          const payload = { games: { [tab]: draft } };
          const value = await api('/apply', { method: 'POST', body: JSON.stringify(payload) });
          setDirty((current) => ({ ...current, [tab]: false }));
          dirtyRef.current = { ...dirtyRef.current, [tab]: false };
          setMessage(value.note || t('applied'));
          await load(true);
        } catch (err) {
          setMessage(`${t('error')}: ${String(err.message || err)}`);
        } finally {
          setBusy('');
        }
      };

      const disableAll = async () => {
        setBusy('disable');
        setMessage('');
        try {
          await api('/disable', { method: 'POST', body: '{}' });
          setDirty({});
          dirtyRef.current = {};
          setMessage(t('applied'));
          await load(true);
        } catch (err) {
          setMessage(`${t('error')}: ${String(err.message || err)}`);
        } finally {
          setBusy('');
        }
      };

      const runNow = async () => {
        setBusy('run');
        setMessage('');
        try {
          const value = await api('/run', { method: 'POST', body: JSON.stringify({ game: tab }) });
          setMessage(`${t('running')} · runId ${value.runId} · pid ${value.pid}`);
          await load(true);
        } catch (err) {
          setMessage(`${t('error')}: ${String(err.message || err)}`);
        } finally {
          setBusy('');
        }
      };

      const stopRun = async () => {
        setBusy('stop');
        try {
          const value = await api('/stop', { method: 'POST', body: JSON.stringify({ game: tab }) });
          setMessage(value.ok ? `stopped pid ${value.killed}` : String(value.error || ''));
          await load(true);
        } catch (err) {
          setMessage(`${t('error')}: ${String(err.message || err)}`);
        } finally {
          setBusy('');
        }
      };

      const fixDependency = async (check) => {
        const fix = check.fix || {};
        const action = String(fix.action || check.id);
        if (fixing) return;
        setFixing(check.id);
        setMessage(action === 'install-zzz-od' ? t('installingZzz') : action === 'start-zzz-server' ? t('zzzServerStarting') : t('fixing'));
        try {
          const value = await api('/install', {
            method: 'POST',
            body: JSON.stringify({
              action,
              game: tab,
              checkId: check.id,
              checkDetail: check.detail || '',
              title: `游戏日常 · 修复 ${check.label || check.id}`,
            }),
          });
          if (value.sessionId) {
            try {
              const sessions = clientCtx && clientCtx.sessions ? clientCtx.sessions : null;
              if (sessions && typeof sessions.open === 'function') sessions.open(value.sessionId);
            } catch {
              /* 打不开就只提示 */
            }
          }
          if (value.ok === true && !value.sessionId) {
            if (action === 'install-zzz-od') {
              setMessage(value.note || t('zzzInstalled'));
              await load(true);
              await refreshProbe(tab);
              return;
            }
            if (action === 'start-zzz-server') {
              setMessage(value.note || t('zzzServerStarting'));
              await refreshProbe(tab);
              return;
            }
            if (action === 'install-bettergi-mcp' || action === 'fix-bettergi-mcp') {
              setMessage(value.note || t('mcpRegistered'));
              await load(true);
              await refreshProbe(tab);
              return;
            }
            if (action === 'install-bettergi-skill') {
              setMessage(value.note || t('skillInstalled'));
              await refreshProbe(tab);
              return;
            }
          }
          setMessage(`${t('fixed')}${value.sessionId ? ` (session ${value.sessionId.slice(0, 8)}…)` : ''}`);
        } catch (err) {
          setMessage(`${t('error')}: ${String(err.message || err)}`);
        } finally {
          setFixing('');
        }
      };

      const tabs = state ? state.games : [
        { id: 'genshin', title: '原神', canRun: true },
        { id: 'hi', title: '崩坏3', canRun: true },
        { id: 'sr', title: '崩坏：星穹铁道', canRun: true },
        { id: 'zzz', title: '绝区零', canRun: false },
      ];

      const version = (state && state.version) || (update && update.current) || '';
      const showUpdate = Boolean(update && update.hasUpdate && !updateHidden);
      const fill = (template, values) =>
        String(template || '').replace(/\{(\w+)\}/g, (match, name) => (values[name] === undefined ? match : String(values[name])));

      const updateBlock = h('div', { className: 'gd-update', 'data-tone': showUpdate ? 'warn' : 'ok' },
        h('div', { className: 'gd-update-head' },
          h('h3', { className: 'gd-update-title' },
            showUpdate
              ? `${t('updateFound')} v${update.latest}`
              : update && update.ok === false
                ? t('updateFailed')
                : `${t('versionLabel')} v${version} · ${t('updateIsLatest')}`
          ),
          h('div', { className: 'gd-update-actions' },
            showUpdate
              ? [
                  h('button', { key: 'now', className: 'gd-btn', 'data-primary': '1', disabled: Boolean(updateBusy), onClick: runUpdate }, updateBusy ? t('updateRunning') : t('updateNow')),
                  h('button', { key: 'later', className: 'gd-btn', onClick: () => setUpdateHidden(true) }, t('updateLater')),
                  update.releases ? h('a', { key: 'notes', className: 'gd-link', href: update.releases, target: '_blank', rel: 'noreferrer' }, t('updateNotes')) : null,
                ]
              : h('button', { key: 'check', className: 'gd-link', onClick: () => checkUpdate(true) }, updateBusy ? t('updateChecking') : t('updateChecking'))
          )
        ),
        showUpdate ? h('p', { className: 'gd-update-body' }, fill(t('updateBody'), { latest: update.latest, current: update.current })) : null,
        showUpdate ? h('p', { className: 'gd-update-body' }, t('updateRestartHint')) : null,
        update && update.ok === false && !updateHidden ? h('p', { className: 'gd-update-body' }, String(update.error || '')) : null
      );

      return h(
        'div',
        { className: 'gd-wrap' },
        h('div', null,
          h('h2', { style: { margin: '0 0 4px', fontSize: '18px' } }, t('title')),
          h('p', { className: 'gd-sub', style: { margin: 0 } }, t('subtitle'))
        ),
        error ? h('p', { className: 'gd-hint' }, `${t('error')}: ${error}`) : null,
        updateBlock,
        state?.linked ? h(LinkedPanel, { t, view: state.linked, reload: load, clientCtx }) : null,
        h('div', { className: 'gd-tabs', role: 'tablist' }, tabs.map((item) =>
          h('button', {
            key: item.id,
            role: 'tab',
            'aria-selected': item.id === tab ? 'true' : 'false',
            className: 'gd-tab',
            'data-active': item.id === tab ? '1' : '0',
            'data-disabled': item.canRun === false ? '1' : '0',
            onClick: () => selectTab(item.id),
          }, item.canRun === false ? `${item.title} · ${t('tabPaused')}` : item.title)
        )),
        !state
          ? h('p', { className: 'gd-empty' }, t('loading'))
          : game && draft
            ? h(GamePanel, {
                t,
                game,
                state,
                draft,
                dirty: Boolean(dirty[tab]),
                setField,
                save,
                disableAll,
                runNow,
                stopRun,
                toggleDay,
                probe: probe[tab],
                probeLoading,
                refreshProbe: () => refreshProbe(tab),
                fixDependency,
                fixing,
                busy,
                message,
                openReport: setReport,
              })
            : h('p', { className: 'gd-empty' }, t('loading')),
        report ? h(ReportModal, { payload: report, onClose: () => setReport(null), t }) : null
      );
    }

    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(NS, dictionaries), 'game-daily: locale');
      const t = typeof ctx.locale.bind === 'function' ? ctx.locale.bind(NS) : (key) => (dictionaries.zh[key] || key);
      const style = document.createElement('style');
      style.setAttribute('data-plugin-css', 'dsh-game-daily');
      style.textContent = CSS;
      document.head.appendChild(style);
      ctx.effect(() => () => style.remove(), 'game-daily: style');
      const slots = (typeof ctx.get === 'function' ? ctx.get('slots') : null) || ctx.slots;
      slots.inject('settings.section', () =>
        slots.register(
          {
            name: 'settings.section',
            id: 'game-daily',
            order: 35,
            label: () => t('nav'),
            locale: NS,
          },
          () => h(Panel, { t, clientCtx: ctx })
        )
      );
    }

    return { apply, inject: ['slots', 'locale'] };
  },
});
