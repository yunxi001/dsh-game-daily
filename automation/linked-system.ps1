param([Parameter(Mandatory=$true)][string]$Action, [string]$RequestFile)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$request = if ($RequestFile) { Get-Content -LiteralPath $RequestFile -Raw -Encoding UTF8 | ConvertFrom-Json } else { $null }
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public class LinkedDesktop {
  [StructLayout(LayoutKind.Sequential)] public struct Power { public byte AC, Flag, Percent, Reserved; public uint Life, Full; }
  [DllImport("kernel32.dll")] public static extern bool GetSystemPowerStatus(out Power p);
  [DllImport("user32.dll")] public static extern IntPtr OpenInputDesktop(uint f, bool i, uint a);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern bool GetUserObjectInformation(IntPtr h, int n, System.Text.StringBuilder b, int l, out int needed);
  [DllImport("user32.dll")] public static extern bool CloseDesktop(IntPtr h);
  [DllImport("user32.dll")] public static extern short GetAsyncKeyState(int key);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr window, out uint pid);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr window);
}
'@
function Snapshot {
  @(Get-CimInstance Win32_Process -ErrorAction Stop | ForEach-Object {
    $birth = if ($_.CreationDate) { ([datetime]$_.CreationDate).ToUniversalTime().ToString('o') } else { '' }
    $createdAt = if ($_.CreationDate) { ([datetime]$_.CreationDate).ToUniversalTime().Subtract([datetime]'1970-01-01').TotalMilliseconds } else { $null }
    [ordered]@{ pid=[int]$_.ProcessId; parent=[int]$_.ParentProcessId; name=[string]$_.Name; path=[string]$_.ExecutablePath; birth=$birth; createdAt=$createdAt }
  })
}
try {
  $value = switch ($Action) {
    'snapshot' { @{ok=$true; processes=@(Snapshot)} }
    'preflight' {
      $power = New-Object LinkedDesktop+Power
      if (-not [LinkedDesktop]::GetSystemPowerStatus([ref]$power) -or $power.AC -ne 1) { throw '未连接交流电源或无法读取电源状态' }
      $desktop = [LinkedDesktop]::OpenInputDesktop(0, $false, 1)
      if ($desktop -eq [IntPtr]::Zero) { throw 'Windows 桌面未解锁或无法访问' }
      try {
        $name = New-Object Text.StringBuilder 256
        $needed = 0
        if (-not [LinkedDesktop]::GetUserObjectInformation($desktop, 2, $name, 512, [ref]$needed) -or $name.ToString() -ne 'Default') { throw '当前不是正常交互桌面' }
      } finally { [LinkedDesktop]::CloseDesktop($desktop) | Out-Null }
      $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
      $principal = New-Object Security.Principal.WindowsPrincipal($identity)
      if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw '联动需要已授权的管理员上下文，不会自动提升权限或绕过 UAC' }
      @{ok=$true; ac=$true; unlocked=$true; admin=$true}
    }
    'terminate' {
      $item = @(Snapshot | Where-Object { $_.pid -eq [int]$request.pid })
      if ($item.Count -eq 0) { @{ok=$true; absent=$true}; break }
      if ($item.Count -ne 1 -or $item[0].birth -ne $request.birth -or -not $item[0].path -or $item[0].path -ine $request.path) { throw 'PID 创建时间或路径不匹配，拒绝终止' }
      # 再取进程句柄并核对创建时间，防止检查与操作之间 PID 被复用。
      $process = Get-Process -Id ([int]$request.pid) -ErrorAction Stop
      $handle = $process.Handle
      if ([Math]::Abs($process.StartTime.ToUniversalTime().Ticks - ([datetime]$request.birth).ToUniversalTime().Ticks) -gt 9) { throw '进程创建时间发生变化' }
      $process.Kill()
      if (-not $process.WaitForExit(10000)) { throw '进程未在限定时间内退出' }
      @{ok=$true; stopped=$true}
    }
    'service' {
      $service = Get-Service -Name ([string]$request.name) -ErrorAction SilentlyContinue
      if (-not $service -or $service.Status -eq 'Stopped') { @{ok=$true; skipped=$true}; break }
      Stop-Service -InputObject $service -ErrorAction Stop
      $service.WaitForStatus('Stopped', [TimeSpan]::FromSeconds(20))
      @{ok=$true; stopped=$true}
    }
    'program' {
      $items = @(Snapshot | Where-Object { $_.name -ieq $request.name })
      foreach ($item in $items) {
        if (-not $item.path -or $item.path -ine $request.path) { throw '后台程序路径无法确认，拒绝关闭' }
        $process = Get-Process -Id $item.pid -ErrorAction Stop
        $handle = $process.Handle
        if ([Math]::Abs($process.StartTime.ToUniversalTime().Ticks - ([datetime]$item.birth).ToUniversalTime().Ticks) -gt 9) { throw '后台程序 PID 已复用' }
        if (-not $process.CloseMainWindow() -or -not $process.WaitForExit(15000)) { throw '程序未正常退出，可能需要保存内容；不会强制关闭' }
      }
      @{ok=$true; skipped=($items.Count -eq 0)}
    }
    'power' {
      if ($request.highPerformance) {
        $active = & powercfg.exe /getactivescheme
        if ($LASTEXITCODE -ne 0) { throw '无法读取电源方案' }
        if (($active -join '') -notmatch '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c') { & powercfg.exe /setactive SCHEME_MIN | Out-Null; if ($LASTEXITCODE -ne 0) { throw '高性能方案设置失败' } }
        $active = & powercfg.exe /getactivescheme
        if ($LASTEXITCODE -ne 0 -or ($active -join '') -notmatch '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c') { throw '高性能方案回读失败' }
      }
      if ($request.preventSleep) {
        foreach ($setting in @('VIDEOIDLE','STANDBYIDLE')) {
          $subgroup = if ($setting -eq 'VIDEOIDLE') { 'SUB_VIDEO' } else { 'SUB_SLEEP' }
          $query = & powercfg.exe /query SCHEME_CURRENT $subgroup $setting
          if ($LASTEXITCODE -ne 0) { throw '电源超时读取失败' }
          $hex = [regex]::Matches(($query -join "`n"), '0x[0-9a-fA-F]{8}')
          if ($hex.Count -lt 2) { throw '无法识别电源超时接口' }
          if ([Convert]::ToInt32($hex[$hex.Count-2].Value.Substring(2),16) -ne 0) {
            & powercfg.exe /setacvalueindex SCHEME_CURRENT $subgroup $setting 0 | Out-Null
            if ($LASTEXITCODE -ne 0) { throw '电源超时设置失败' }
            & powercfg.exe /setactive SCHEME_CURRENT | Out-Null
          }
          $verify = & powercfg.exe /query SCHEME_CURRENT $subgroup $setting
          $check = [regex]::Matches(($verify -join "`n"), '0x[0-9a-fA-F]{8}')
          if ($LASTEXITCODE -ne 0 -or $check.Count -lt 2 -or [Convert]::ToInt32($check[$check.Count-2].Value.Substring(2),16) -ne 0) { throw '电源超时回读失败' }
        }
      }
      @{ok=$true}
    }
    'brightness' {
      $monitors = @(Get-CimInstance -Namespace root/wmi -ClassName WmiMonitorBrightness -ErrorAction Stop | Where-Object Active)
      if ($monitors.Count -ne 1) { throw '亮度接口必须能唯一识别活动显示器' }
      $monitor = $monitors[0]
      if ($request -and $request.set -eq $true) {
        if ($monitor.InstanceName -ne $request.instance) { throw '显示器标识发生变化' }
        $method = Get-CimInstance -Namespace root/wmi -ClassName WmiMonitorBrightnessMethods | Where-Object { $_.InstanceName -eq $monitor.InstanceName }
        Invoke-CimMethod -InputObject $method -MethodName WmiSetBrightness -Arguments @{Timeout=[uint32]1; Brightness=[byte]$request.value} | Out-Null
        $monitor = Get-CimInstance -Namespace root/wmi -ClassName WmiMonitorBrightness | Where-Object { $_.InstanceName -eq $monitor.InstanceName }
        if ([int]$monitor.CurrentBrightness -ne [int]$request.value) { throw '亮度设置回读失败' }
      }
      @{ok=$true; instance=$monitor.InstanceName; value=[int]$monitor.CurrentBrightness}
    }
    'focus' {
      $process = Get-Process -Id ([int]$request.pid) -ErrorAction SilentlyContinue
      if (-not $process) { @{ok=$true; focused=$false}; break }
      $handle = $process.Handle
      if ([Math]::Abs($process.StartTime.ToUniversalTime().Ticks - ([datetime]$request.birth).ToUniversalTime().Ticks) -gt 9 -or $process.Path -ine $request.path) { throw '前台守护的进程身份已变化' }
      $window = $process.MainWindowHandle
      [uint32]$windowPid = 0
      if ($window -eq [IntPtr]::Zero -or [LinkedDesktop]::GetWindowThreadProcessId($window, [ref]$windowPid) -eq 0 -or $windowPid -ne $process.Id -or $process.HasExited) { @{ok=$true; focused=$false}; break }
      @{ok=$true; focused=([LinkedDesktop]::GetForegroundWindow() -eq $window -or [LinkedDesktop]::SetForegroundWindow($window))}
    }
    'input-idle' {
      # 锁屏或切换桌面时，零值不能证明输入已释放。
      $desktop = [LinkedDesktop]::OpenInputDesktop(0, $false, 1)
      if ($desktop -eq [IntPtr]::Zero) { throw '无法读取交互桌面输入状态' }
      try {
        $name = New-Object Text.StringBuilder 256
        $needed = 0
        if (-not [LinkedDesktop]::GetUserObjectInformation($desktop, 2, $name, 512, [ref]$needed) -or $name.ToString() -ne 'Default') { throw '当前桌面无法核验输入状态' }
        $idle = $true
        foreach ($key in 1..254) { if ([LinkedDesktop]::GetAsyncKeyState($key) -lt 0) { $idle = $false; break } }
        @{ok=$true; idle=$idle}
      } finally { [LinkedDesktop]::CloseDesktop($desktop) | Out-Null }
    }
    default { throw '未知系统操作' }
  }
  $value | ConvertTo-Json -Depth 8 -Compress
} catch { @{ok=$false; error=[string]$_.Exception.Message} | ConvertTo-Json -Compress; exit 1 }
