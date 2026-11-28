import { isWeekdays } from './games.mjs';

export const LINKED_OVERHEAD_MIN = 45;
export const LINKED_BUDGET = Object.freeze({ prepare: 5, launch: 10, cleanup: 5, restore: 5, margin: 5 });
const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;

export function defaultLinkedConfig() {
  return {
    enabled: false,
    schedule: { time: '', weekdays: 'daily', catchUp: true },
    foregroundGuard: true,
    ai: { provider: '', model: '' },
    timeouts: { sr: 60, genshin: 150 },
    preparation: { services: [], programs: [], highPerformance: false, preventSleep: false, dimBrightness: false, brightness: 0 },
  };
}

// 保存配置不代表批准真实执行；授权凭据按配置摘要单独保存。
export function normalizeLinkedConfig(raw = {}) {
  const base = defaultLinkedConfig();
  const src = raw && typeof raw === 'object' ? raw : {};
  const schedule = src.schedule || {};
  const prep = src.preparation || {};
  const timeout = (value, fallback) => Number.isFinite(value) ? Math.min(1440, Math.max(5, Math.round(value))) : fallback;
  const entries = (list, kind) => (Array.isArray(list) ? list : []).slice(0, 30).map((row) => ({
    name: typeof row?.name === 'string' ? row.name.trim().slice(0, 120) : '',
    ...(kind === 'program' ? { path: typeof row?.path === 'string' ? row.path.trim().slice(0, 400) : '' } : {}),
    critical: row?.critical !== false,
  }));
  return {
    enabled: src.enabled === true,
    schedule: { time: timePattern.test(schedule.time || '') ? schedule.time : '', weekdays: schedule.weekdays === 'daily' || isWeekdays(schedule.weekdays) ? schedule.weekdays : 'daily', catchUp: schedule.catchUp !== false },
    foregroundGuard: src.foregroundGuard !== false,
    ai: { provider: typeof src.ai?.provider === 'string' ? src.ai.provider.trim().slice(0, 120) : '', model: typeof src.ai?.model === 'string' ? src.ai.model.trim().slice(0, 160) : '' },
    timeouts: { sr: timeout(src.timeouts?.sr, base.timeouts.sr), genshin: timeout(src.timeouts?.genshin, base.timeouts.genshin) },
    preparation: { services: entries(prep.services, 'service'), programs: entries(prep.programs, 'program'), highPerformance: prep.highPerformance === true, preventSleep: prep.preventSleep === true, dimBrightness: prep.dimBrightness === true, brightness: Math.min(100, Math.max(0, Math.round(Number(prep.brightness) || 0))) },
  };
}

export function requireLinkedAiRoute(config) {
  const route = config.ai;
  if (!/^[\w.-]+$/.test(route?.provider || '') || !/^[\w./:-]+$/.test(route?.model || '') || route.model.includes('://')) {
    throw new Error('请填写并确认 DSH 模型服务和模型 ID，联动需要 AI 报告');
  }
  return { provider: route.provider, model: route.model };
}

export function validateLinkedConfig(config, { scheduling = false } = {}) {
  if (scheduling && !timePattern.test(config.schedule.time)) throw new Error('请先填写联动排班时间');
  for (const row of config.preparation.services) {
    if (!/^[A-Za-z0-9_.-]+$/.test(row.name)) throw new Error('服务清单必须填写确切服务名，不能使用通配符');
  }
  for (const row of config.preparation.programs) {
    if (!/^[A-Za-z0-9_. -]+\.exe$/i.test(row.name) || !/^[A-Za-z]:[\\/]/.test(row.path) || /[*?]/.test(row.path)) throw new Error('程序清单必须填写确切 exe 名和绝对路径');
  }
  return config;
}

export function outerTimeoutMin(config) { return config.timeouts.sr + config.timeouts.genshin + LINKED_OVERHEAD_MIN; }

// 周期绑定本地日历触发点；补跑只取最近一个已到期周期，不重试已开始的轮次。
export function scheduleCycle(config, now = new Date()) {
  if (!timePattern.test(config.schedule.time)) return null;
  const [hh, mm] = config.schedule.time.split(':').map(Number);
  for (let offset = 0; offset < 8; offset++) {
    const date = new Date(now);
    date.setDate(date.getDate() - offset);
    date.setHours(hh, mm, 0, 0);
    const day = date.getDay() || 7;
    if (date > now || (config.schedule.weekdays !== 'daily' && !config.schedule.weekdays.includes(day))) continue;
    if (!config.schedule.catchUp && now - date > 60_000) return null;
    return date.toISOString();
  }
  return null;
}
