// 只创建隔离锁文件；不启动游戏或操作用户进程。
import { acquireRunLock } from '../lib/run-lock.mjs';
try {
  const lease = acquireRunLock(process.argv[2]);
  process.stdout.write('acquired\n');
  setTimeout(() => { if (process.argv[3] !== 'orphan') lease.release(); }, 1500);
} catch (error) { process.stdout.write(`blocked:${error.message}\n`); process.exitCode = 2; }
