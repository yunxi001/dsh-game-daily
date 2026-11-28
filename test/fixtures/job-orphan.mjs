// 仅供原生容器测试，创建无业务的子进程后立即退出。
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const leaf = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 15000)'], { detached: true, windowsHide: true, stdio: 'ignore' });
fs.writeFileSync(process.argv[2], String(leaf.pid));
leaf.unref();
