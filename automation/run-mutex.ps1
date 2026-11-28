param([string]$MutexName, [int]$OwnerPid, [string]$OwnerBirth, [string]$SignalDir)
# Windows 内核互斥量由句柄生命周期释放，不依赖删除残留锁文件。
$ErrorActionPreference = 'Stop'
$mutex = $null
$acquired = $false
try {
  $mutex = New-Object Threading.Mutex($false, $MutexName)
  try { $acquired = $mutex.WaitOne(0) } catch [Threading.AbandonedMutexException] { $acquired = $true }
  if (-not $acquired) { [IO.File]::WriteAllText((Join-Path $SignalDir 'ready.json'), '{"ok":false}'); exit 2 }
  [IO.File]::WriteAllText((Join-Path $SignalDir 'ready.json'), '{"ok":true}')
  while (-not [IO.File]::Exists((Join-Path $SignalDir 'stop'))) {
    $owner = Get-Process -Id $OwnerPid -ErrorAction SilentlyContinue
    if (-not $owner -or $owner.StartTime.ToUniversalTime().Ticks.ToString() -ne $OwnerBirth) { break }
    Start-Sleep -Milliseconds 100
  }
} catch {
  $message = @{ok=$false; error=[string]$_.Exception.Message} | ConvertTo-Json -Compress
  [IO.File]::WriteAllText((Join-Path $SignalDir 'ready.json'), $message)
} finally {
  if ($acquired -and $mutex) { $mutex.ReleaseMutex() }
  if ($mutex) { $mutex.Dispose() }
  [IO.File]::WriteAllText((Join-Path $SignalDir 'released'), '1')
}
