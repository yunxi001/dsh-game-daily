import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const files = ['index.js', 'client.js', ...fs.readdirSync(path.join(root, 'lib')).filter((name) => name.endsWith('.mjs')).map((name) => `lib/${name}`), 'automation/run-linked.mjs'];
for (const file of files) {
  const result = spawnSync(process.execPath, ['--check', path.join(root, file)], { encoding: 'utf8', windowsHide: true });
  if (result.error) throw result.error;
  if (result.status !== 0) { process.stderr.write(result.stderr); process.exit(1); }
}
if (process.platform === 'win32') {
  const script = "$ErrorActionPreference='Stop'; foreach($f in @('automation/linked-system.ps1','automation/run-mutex.ps1','automation/game-daily-register.ps1','test/fixtures/scheduler.ps1','test/fixtures/job-worker.ps1')){$tokens=$null;$errors=$null;[System.Management.Automation.Language.Parser]::ParseFile((Join-Path (Get-Location) $f),[ref]$tokens,[ref]$errors)|Out-Null;if($errors.Count){$errors|Out-String|Write-Error;exit 1}}; $source=(Get-Content automation/linked-system.ps1 -Raw); $begin=$source.IndexOf('using System;'); $end=$source.IndexOf([string][char]39 + '@', $begin); Add-Type -TypeDefinition $source.Substring($begin, $end-$begin); Add-Type -Path (Join-Path (Get-Location) 'automation/linked-job.cs'); exit 0";
  const result = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { cwd: root, encoding: 'utf8', windowsHide: true });
  if (result.error) throw result.error;
  if (result.status !== 0) { process.stderr.write(result.stderr); process.exit(1); }
}
process.stdout.write(`语法检查通过：${files.length} 个 JavaScript 模块，Windows 上另检查 5 个 PowerShell 文件及 2 段 C#\n`);
