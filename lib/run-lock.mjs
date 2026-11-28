import fs from 'node:fs';
import path from 'node:path';
import { randomUUID, createHash } from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const pause = () => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25);
function acquireWindowsMutex(stateDir, owner) {
  const token = randomUUID();
  const dir = path.join(stateDir, 'automation', 'execution.lock');
  const signalDir = path.join(stateDir, 'automation', 'lock-signals', token);
  fs.mkdirSync(signalDir, { recursive: true });
  const birth = processIdentity(process.pid);
  if (!birth) throw new Error('无法核对控制器创建时间');
  const key = createHash('sha256').update(path.resolve(stateDir).toLowerCase()).digest('hex');
  const script = fileURLToPath(new URL('../automation/run-mutex.ps1', import.meta.url));
  const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-File', script, '-MutexName', `Global\\DshGameDaily-${key}`, '-OwnerPid', String(process.pid), '-OwnerBirth', birth, '-SignalDir', signalDir], { windowsHide: true, stdio: 'ignore' });
  child.on('error', () => {});
  child.unref();
  const readyFile = path.join(signalDir, 'ready.json');
  const deadline = Date.now() + 15000;
  let ready;
  while (Date.now() < deadline) {
    try { ready = JSON.parse(fs.readFileSync(readyFile, 'utf8')); break; } catch { pause(); }
  }
  if (!ready?.ok) {
    fs.writeFileSync(path.join(signalDir, 'stop'), '1');
    throw new Error(ready?.error || (ready ? '已有运行持锁' : '等待 Windows 运行锁超时'));
  }
  const record = { token, pid: process.pid, birth, owner, mutexPid: child.pid };
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'owner.json'), JSON.stringify(record));
  } catch (error) {
    fs.writeFileSync(path.join(signalDir, 'stop'), '1');
    throw error;
  }
  return { ...record, stateDir, signalDir, release() {
    try {
      const current = JSON.parse(fs.readFileSync(path.join(dir, 'owner.json'), 'utf8'));
      if (current.token !== token) throw new Error('不能释放其他运行的锁');
      fs.unlinkSync(path.join(dir, 'owner.json'));
      fs.rmdirSync(dir);
    } finally {
      fs.writeFileSync(path.join(signalDir, 'stop'), '1');
      const releaseDeadline = Date.now() + 5000;
      while (!fs.existsSync(path.join(signalDir, 'released')) && Date.now() < releaseDeadline) pause();
      if (!fs.existsSync(path.join(signalDir, 'released'))) throw new Error('Windows 运行锁未确认释放');
    }
  } };
}

export function processIdentity(pid) {
  if (process.platform === 'win32') {
    const text = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `$ErrorActionPreference='Stop'; $p=Get-Process -Id ${Number(pid)} -ErrorAction SilentlyContinue; if($p){$p.StartTime.ToUniversalTime().Ticks.ToString()}; exit 0`], { encoding: 'utf8', windowsHide: true, timeout: 15000 }).trim();
    return text || null;
  }
  try { return fs.readFileSync(`/proc/${pid}/stat`, 'utf8').split(') ')[1].split(' ')[19]; }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
}

export function acquireRunLock(stateDir, { owner = 'single', identity = processIdentity } = {}) {
  if (process.platform === 'win32' && identity === processIdentity) return acquireWindowsMutex(stateDir, owner);
  const dir = path.join(stateDir, 'automation', 'execution.lock');
  fs.mkdirSync(path.dirname(dir), { recursive: true });
  const record = { token: randomUUID(), pid: process.pid, birth: identity(process.pid), owner };
  if (!record.birth) throw new Error('无法核对当前进程创建时间，拒绝获取运行锁');
  const publish = `${dir}.candidate-${record.token}`;
  fs.mkdirSync(publish);
  fs.writeFileSync(path.join(publish, 'owner.json'), JSON.stringify(record), { flag: 'wx' });
  for (let attempt = 0; attempt < 2; attempt++) {
    try { fs.renameSync(publish, dir); }
    catch (error) {
      if (!fs.existsSync(dir)) throw error;
      fs.unlinkSync(path.join(publish, 'owner.json'));
      fs.rmdirSync(publish);
      let prior;
      try { prior = JSON.parse(fs.readFileSync(path.join(dir, 'owner.json'), 'utf8')); }
      catch { throw new Error('运行锁尚未初始化或已损坏，请检查残留记录'); }
      const birth = identity(prior.pid); // 权限不足抛错，不能据此认定死亡。
      if (birth !== null && birth === prior.birth) throw new Error(`已有运行持锁：${prior.owner}`);
      // 回收标记放在旧目录内部；其他竞争者不能越过该标记删除新锁。
      let reaper;
      try { reaper = fs.openSync(path.join(dir, 'reaping'), 'wx'); }
      catch { throw new Error('其他进程正在回收运行锁'); }
      fs.closeSync(reaper);
      const current = JSON.parse(fs.readFileSync(path.join(dir, 'owner.json'), 'utf8'));
      if (current.token !== prior.token) { fs.unlinkSync(path.join(dir, 'reaping')); throw new Error('运行锁所有者发生变化'); }
      const retired = `${dir}.retired-${record.token}`;
      fs.renameSync(dir, retired);
      fs.unlinkSync(path.join(retired, 'owner.json'));
      fs.unlinkSync(path.join(retired, 'reaping'));
      fs.rmdirSync(retired);
      fs.mkdirSync(publish);
      fs.writeFileSync(path.join(publish, 'owner.json'), JSON.stringify(record), { flag: 'wx' });
      continue;
    }
    return { ...record, stateDir, release() {
      const current = JSON.parse(fs.readFileSync(path.join(dir, 'owner.json'), 'utf8'));
      if (current.token !== record.token) throw new Error('不能释放其他运行的锁');
      const retired = `${dir}.released-${record.token}`;
      fs.renameSync(dir, retired);
      fs.unlinkSync(path.join(retired, 'owner.json'));
      fs.rmdirSync(retired);
    } };
  }
  throw new Error('未能获得运行锁');
}

export function ownsRunLock(lease, stateDir) {
  try {
    if (lease?.mutexPid) {
      if (fs.existsSync(path.join(lease.signalDir, 'released'))) return false;
      try { process.kill(lease.mutexPid, 0); } catch (error) { if (error.code !== 'EPERM') return false; }
    }
    return lease?.pid === process.pid && lease.stateDir === stateDir && JSON.parse(fs.readFileSync(path.join(stateDir, 'automation', 'execution.lock', 'owner.json'), 'utf8')).token === lease.token;
  }
  catch { return false; }
}
