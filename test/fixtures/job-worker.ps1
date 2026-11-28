param([string]$JobSource, [string]$NodeExe, [string]$OrphanScript, [string]$PidFile)
$ErrorActionPreference = 'Stop'
Add-Type -Path $JobSource
$jobId = [Guid]::NewGuid().ToString('D')
$jobName = 'Global\DshGameDailyLinked-' + $jobId
$request = "$PidFile.job.json"
$systemScript = Join-Path (Split-Path -Parent $JobSource) 'linked-system.ps1'
@{ jobId=$jobId; workerPid=$PID } | ConvertTo-Json -Compress | Set-Content -LiteralPath $request -Encoding UTF8
$loaded = & powershell.exe -NoProfile -NonInteractive -File $systemScript -Action job-create -RequestFile $request
if ($LASTEXITCODE -ne 0 -or -not ($loaded | ConvertFrom-Json).ok) { throw "Job setup failed: $loaded" }
& $NodeExe $OrphanScript $PidFile
if ($LASTEXITCODE -ne 0) { throw '无法创建测试夹具进程' }
$leaf = [int](Get-Content -LiteralPath $PidFile -Raw)
$members = [LinkedJob]::Members($jobName)
if ($members -notcontains $PID -or $members -notcontains $leaf) { throw "Job membership mismatch (worker=$PID leaf=$leaf members=$($members -join ',') alive=$([bool](Get-Process -Id $leaf -ErrorAction SilentlyContinue)))" }
$output = & powershell.exe -NoProfile -NonInteractive -File $systemScript -Action snapshot -RequestFile $request
if ($LASTEXITCODE -ne 0) { throw "Job snapshot failed: $output" }
$snapshot = $output | ConvertFrom-Json
$identity = $snapshot.processes | Where-Object pid -eq $leaf
if ($snapshot.jobGone -or $snapshot.jobMembers -notcontains $leaf -or $snapshot.jobMembers -contains $PID -or -not $identity.path -or -not $identity.birth) { throw '容器快照缺少可信成员身份' }
@{ name=$jobName; leaf=$leaf; members=@($members) } | ConvertTo-Json -Compress
