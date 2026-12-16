<#
  Kule İttifakı — Asker, Süvari, Kale, Duvar, Kule ve Kamp ULTRA GPU Render Yürütücüsü
  • Tüm kaleler (Sv.1–5 + hasarlı/yıkık), duvar/kule bariyerleri, kamplar, 3D kartlar ve 10 birlik animasyon atlasını
    RTX 5070 Ti OptiX GPU üzerinde 2× Lanczos3 SSAA + --quality=ultra kalitesinde üretir.
  • Windows 11 uyku kilidi (ES_CONTINUOUS | ES_SYSTEM_REQUIRED) + canlı GPU telemetrisi + --resume devam desteği.

  Kullanım:
    powershell -ExecutionPolicy Bypass -File art\run_army_structures_ultra.ps1
    powershell -ExecutionPolicy Bypass -File art\run_army_structures_ultra.ps1 -Force
#>
param(
    [string]$Targets = "barriers,camps,towers,cards,units",
    [string]$Quality = "ultra",
    [string]$Only = "",
    [switch]$Force
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
$LogFile = Join-Path $Root "art\ultra_render.log"

$BlenderExe = @(Get-Command blender -ErrorAction SilentlyContinue | ForEach-Object { $_.Source }) +
              @(Get-ChildItem "C:\Program Files\Blender Foundation\*\blender.exe" -ErrorAction SilentlyContinue | ForEach-Object { $_.FullName }) |
              Select-Object -First 1
if (-not $BlenderExe) { throw "Blender 5.3 yürütülebilir dosyası bulunamadı!" }

Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class ArmyWakeLock {
    public const uint ES_CONTINUOUS = 0x80000000;
    public const uint ES_SYSTEM_REQUIRED = 0x00000001;
    [DllImport("kernel32.dll", CharSet = CharSet.Auto, SetLastError = true)]
    public static extern uint SetThreadExecutionState(uint esFlags);
}
"@

$targetList = $Targets.Split(",") | ForEach-Object { $_.Trim() } | Where-Object { $_ -ne "" }
$argsList = @("-b", "-P", (Join-Path $Root "art\build_assets.py"), "--") + $targetList + @("--quality=$Quality", "--resume")
if ($Force) { $argsList += "--force" }
if ($Only -ne "") { $argsList += "--only=$Only" }

Write-Host "=== KULE İTTİFAKI ORDU, KALE, DUVAR & KAMP ULTRA GPU RENDER BAŞLIYOR ===" -ForegroundColor Cyan
Write-Host "Blender : $BlenderExe"
Write-Host "Komut   : $($argsList -join ' ')"
Write-Host "Log     : $LogFile"

[ArmyWakeLock]::SetThreadExecutionState([ArmyWakeLock]::ES_CONTINUOUS -bor [ArmyWakeLock]::ES_SYSTEM_REQUIRED) | Out-Null
try {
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
    Write-Host "=== TÜM ORDU, KALE, DUVAR VE KAMP ULTRA RENDERLARI TAMAMLANDI ===" -ForegroundColor Green
} finally {
    [ArmyWakeLock]::SetThreadExecutionState([ArmyWakeLock]::ES_CONTINUOUS) | Out-Null
    Write-Host "Windows uyku kilidi serbest bırakıldı." -ForegroundColor Yellow
}
