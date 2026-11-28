param([string]$StateDir, [string]$ScriptPath)
Import-Module Microsoft.PowerShell.Management
Import-Module Microsoft.PowerShell.Utility
$PSModuleAutoLoadingPreference = 'None'
# 以函数覆盖所有任务计划程序接口；脚本只在隔离目录生成预演结果。
function global:Get-ScheduledTask { param($TaskName, $ErrorAction) return $null }
function global:New-ScheduledTaskTrigger { param([switch]$Daily, [switch]$Weekly, $DaysOfWeek, $At, $ErrorAction) return @{At=$At} }
function global:New-ScheduledTaskAction {
  param($Execute, $Argument, $WorkingDirectory)
  @{Execute=$Execute; Argument=$Argument; WorkingDirectory=$WorkingDirectory} | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $StateDir 'action-captured.json') -Encoding UTF8
  return @{Execute=$Execute}
}
function global:New-ScheduledTaskSettingsSet {
  param([switch]$AllowStartIfOnBatteries, [switch]$DontStopIfGoingOnBatteries, [switch]$StartWhenAvailable, [switch]$WakeToRun, $MultipleInstances, $ExecutionTimeLimit)
  @{Minutes=$ExecutionTimeLimit.TotalMinutes; CatchUp=$StartWhenAvailable.IsPresent; MultipleInstances=$MultipleInstances} | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $StateDir 'settings-captured.json') -Encoding UTF8
  return @{}
}
function global:New-ScheduledTaskPrincipal { param($UserId,$LogonType,$RunLevel,$ErrorAction) return @{} }
function global:Register-ScheduledTask { throw '测试禁止注册真实任务' }
function global:Unregister-ScheduledTask { throw '测试禁止删除真实任务' }
& $ScriptPath -StateDir $StateDir -LinkedOnly -DryRun -NoElevate
exit $LASTEXITCODE
