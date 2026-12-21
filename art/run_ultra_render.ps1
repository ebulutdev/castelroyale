<#
  Kule İttifakı — Kesintisiz Gece / Arka Plan Blender 5.3 Cycles "--quality=ultra" Render Çalıştırıcısı
  • Win32 SetThreadExecutionState(ES_CONTINUOUS | ES_SYSTEM_REQUIRED) ile Windows uykusunu engeller (monitör kapanabilir!)
  • RTX OptiX GPU'yu tam yükte (AboveNormal öncelik) çalıştırır, sıcaklığı ve % kullanımını canlı loglar
  • --resume desteğiyle yarıda kesilse bile kaldığı varlıktan devam eder

  Kullanım:
    powershell -ExecutionPolicy Bypass -File art\run_ultra_render.ps1
    powershell -ExecutionPolicy Bypass -File art\run_ultra_render.ps1 -Targets "biomes,props3d,blitz_structures" -Only "castle_keep_1"
    powershell -ExecutionPolicy Bypass -File art\run_ultra_render.ps1 -Targets continent -Quality draft -Seasons spring
  Kıta (continent) her mevsim için AYRI Blender işleminde render edilir: 15360 px karede VRAM/RAM birikmez.
#>
param(
    [string]$Targets = "biomes,props3d,blitz_structures,continent",
    [string]$Quality = "ultra",
    [string]$Only = "",
    [string]$Seasons = "spring,summer,autumn,frost,winter",
    [switch]$Night,
    [switch]$Force,
    # Harita yerleşimi: "" / m8 = mevcut 8 kişilik harita; m6, m3, m2 = oranlı küçük haritalar (ayrı klasör)
    [string]$Layout = ""
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
$LogFile = Join-Path $Root "art\ultra_render.log"

$BlenderExe = @(Get-Command blender -ErrorAction SilentlyContinue | ForEach-Object { $_.Source }) +
              @(Get-ChildItem "C:\Program Files\Blender Foundation\*\blender.exe" -ErrorAction SilentlyContinue | ForEach-Object { $_.FullName }) |
              Select-Object -First 1
if (-not $BlenderExe) { throw "Blender 5.3 yürütülebilir dosyası bulunamadı!" }

# Win32 uyku engelleyici (monitör kapanabilir, PC ve GPU uyanık kalır)
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class WakeLock {
    public const uint ES_CONTINUOUS = 0x80000000;
    public const uint ES_SYSTEM_REQUIRED = 0x00000001;
    [DllImport("kernel32.dll", CharSet = CharSet.Auto, SetLastError = true)]
    public static extern uint SetThreadExecutionState(uint esFlags);
}
"@

$targetList = $Targets.Split(",") | ForEach-Object { $_.Trim() } | Where-Object { $_ -ne "" }
$otherTargets = @($targetList | Where-Object { $_ -ne "continent" })
$runs = @()
if ($otherTargets.Count -gt 0) {
    $a = @("-b", "--python-exit-code", "1", "-P", (Join-Path $Root "art\build_assets.py"), "--") + $otherTargets + @("--quality=$Quality", "--resume")
    if ($Force) { $a += "--force" }
    if ($Only -ne "") { $a += "--only=$Only" }
    $runs += ,$a
}
if ($targetList -contains "continent") {
    foreach ($s in ($Seasons.Split(",") | ForEach-Object { $_.Trim() } | Where-Object { $_ -ne "" })) {
        $runs += ,@("-b", "--python-exit-code", "1", "-P", (Join-Path $Root "art\build_assets.py"), "--", "continent", "--quality=$Quality", "--only=$s")
        if ($Night) { $runs[-1] += "--night" }
        if ($Layout -ne "" -and $Layout -ne "m8") { $runs[-1] += "--layout=$Layout" }
    }
}

Write-Host "=== KULE İTTİFAKI ULTRA GPU RENDER BAŞLIYOR ===" -ForegroundColor Cyan
Write-Host "Blender : $BlenderExe"
Write-Host "Log     : $LogFile"

[WakeLock]::SetThreadExecutionState([WakeLock]::ES_CONTINUOUS -bor [WakeLock]::ES_SYSTEM_REQUIRED) | Out-Null
try {
  foreach ($argsList in $runs) {
    Write-Host "Komut   : $($argsList -join ' ')"
    Add-Content -Path $LogFile -Value ("[" + (Get-Date).ToString("HH:mm:ss") + "][RUN] " + ($argsList -join ' '))
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = $BlenderExe
    $psi.Arguments = ($argsList | ForEach-Object { if ($_ -match '\s') { "`"$_`"" } else { $_ } }) -join ' '
    $psi.WorkingDirectory = $Root
    $psi.UseShellExecute = $false
    $proc = [System.Diagnostics.Process]::Start($psi)
    try { $proc.PriorityClass = [System.Diagnostics.ProcessPriorityClass]::AboveNormal } catch {}

    while (-not $proc.HasExited) {
        Start-Sleep -Seconds 15
        try {
            $gpuLine = & nvidia-smi --query-gpu=temperature.gpu,utilization.gpu,memory.used,memory.total,power.draw --format=csv,noheader 2>$null
            if ($gpuLine) {
                $stamp = (Get-Date).ToString("HH:mm:ss")
                $msg = "[$stamp][GPU] $gpuLine"
                Write-Host $msg -ForegroundColor DarkGray
                Add-Content -Path $LogFile -Value $msg
            }
        } catch {}
    }
    $proc.WaitForExit()
    if ($proc.ExitCode -ne 0) {
        throw "Blender exit code: $($proc.ExitCode)"
    }
  }
    Write-Host "=== TÜM ULTRA RENDERLAR BAŞARIYLA TAMAMLANDI ===" -ForegroundColor Green
} finally {
    [WakeLock]::SetThreadExecutionState([WakeLock]::ES_CONTINUOUS) | Out-Null
    Write-Host "Windows uyku kilidi serbest bırakıldı." -ForegroundColor Yellow
}
