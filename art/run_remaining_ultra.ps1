# Kule İttifakı — Kalan Tüm Oyun Varlıkları Ultra GPU Render Başlatıcısı
# Hedefler: icons, ui, clouds (3D hacimsel sis), flames (20 kare alev), snowfx (4 mevsim hava), props & tufts
# Windows uyku kilidi aktif + RTX 5070 Ti OptiX GPU telemetri + canlı log (art/remaining_ultra.log)

$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
$Blender = 'C:\Program Files\Blender Foundation\Blender 5.3\blender.exe'
if (-not (Test-Path $Blender)) {
    $cmd = Get-Command blender -ErrorAction SilentlyContinue
    if ($cmd) { $Blender = $cmd.Source } else { throw 'Blender 5.3 bulunamadı!' }
}

$LogPath = Join-Path $PSScriptRoot 'remaining_ultra.log'
$BuildPy = Join-Path $PSScriptRoot 'build_assets.py'

Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class WinPowerRemaining {
    [DllImport("kernel32.dll", CharSet = CharSet.Auto, SetLastError = true)]
    public static extern uint SetThreadExecutionState(uint esFlags);
    public const uint ES_CONTINUOUS = 0x80000000;
    public const uint ES_SYSTEM_REQUIRED = 0x00000001;
    public const uint ES_AWAYMODE_REQUIRED = 0x00000040;
}
"@

[WinPowerRemaining]::SetThreadExecutionState(
    [WinPowerRemaining]::ES_CONTINUOUS -bor
    [WinPowerRemaining]::ES_SYSTEM_REQUIRED -bor
    [WinPowerRemaining]::ES_AWAYMODE_REQUIRED
) | Out-Null

$ArgsList = @('-b', '-P', $BuildPy, '--', 'icons', 'ui', 'clouds', 'flames', 'snowfx', 'props', 'tufts', '--quality=ultra', '--resume')

Write-Host '=== KULE İTTİFAKI KALAN TÜM VARLIKLAR (BULUT, ALEV, KAR, İKON, UI, DEKOR) ULTRA GPU RENDER BAŞLIYOR ==='
Write-Host "Blender : $Blender"
Write-Host "Komut   : $($ArgsList -join ' ')"
Write-Host "Log     : $LogPath"
"=== BAŞLANGIÇ: $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') ===" | Out-File -FilePath $LogPath -Encoding utf8

$gpuMon = Start-Job -ScriptBlock {
    param($logFile)
    while ($true) {
        try {
            $gpu = & nvidia-smi --query-gpu=temperature.gpu,utilization.gpu,memory.used,memory.total,power.draw --format=csv,noheader 2>$null
            if ($gpu) {
                $ts = Get-Date -Format 'HH:mm:ss'
                $line = "[$ts][GPU] $($gpu.Trim())"
                Write-Output $line
                Add-Content -Path $logFile -Value $line -Encoding utf8 -ErrorAction SilentlyContinue
            }
        } catch {}
        Start-Sleep -Seconds 20
    }
} -ArgumentList $LogPath

$exitCode = 1
try {
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = $Blender
    $psi.Arguments = ($ArgsList | ForEach-Object { if ($_ -match '\s') { '"' + $_ + '"' } else { $_ } }) -join ' '
    $psi.WorkingDirectory = $Root
    $psi.UseShellExecute = $false
    $psi.RedirectStandardOutput = $true
    $psi.RedirectStandardError = $true
    $psi.StandardOutputEncoding = [System.Text.Encoding]::UTF8
    $psi.StandardErrorEncoding = [System.Text.Encoding]::UTF8

    $proc = New-Object System.Diagnostics.Process
    $proc.StartInfo = $psi
    $proc.Start() | Out-Null
    try { $proc.PriorityClass = [System.Diagnostics.ProcessPriorityClass]::Normal } catch {}

    $outTask = $proc.StandardOutput.ReadLineAsync()
    $errTask = $proc.StandardError.ReadLineAsync()

    while (-not $proc.HasExited -or -not $outTask.IsCompleted -or -not $errTask.IsCompleted) {
        $didWork = $false
        if ($outTask.IsCompleted) {
            $line = $outTask.Result
            if ($null -ne $line) {
                if ($line -match '^(GPU:|DONE |FOG_NOISE|WISP |FLAMES |SNOW FX|\[|\[resume\]|\[RESUME|Fra:|.*Saved:|.*Error|.*Traceback|.*Exception)') {
                    Write-Host $line
                    Add-Content -Path $LogPath -Value $line -Encoding utf8 -ErrorAction SilentlyContinue
                }
                $outTask = $proc.StandardOutput.ReadLineAsync()
                $didWork = $true
            }
        }
        if ($errTask.IsCompleted) {
            $eline = $errTask.Result
            if ($null -ne $eline) {
                Write-Host $eline
                Add-Content -Path $LogPath -Value $eline -Encoding utf8 -ErrorAction SilentlyContinue
                $errTask = $proc.StandardError.ReadLineAsync()
                $didWork = $true
            }
        }
        foreach ($gline in (Receive-Job -Job $gpuMon -ErrorAction SilentlyContinue)) {
            Write-Host $gline
        }
        if (-not $didWork) { Start-Sleep -Milliseconds 100 }
    }

    $proc.WaitForExit()
    $exitCode = $proc.ExitCode
    foreach ($gline in (Receive-Job -Job $gpuMon -ErrorAction SilentlyContinue)) {
        Write-Host $gline
    }

    if ($exitCode -eq 0) {
        Write-Host '=== KALAN TÜM ULTRA RENDERLAR BAŞARIYLA TAMAMLANDI ==='
        "=== BİTTİ (OK): $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') ===" | Add-Content -Path $LogPath -Encoding utf8
    } else {
        Write-Host "=== RENDER HATA İLE SONLANDI (EXIT=$exitCode) ==="
        "=== HATA (EXIT=$exitCode): $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') ===" | Add-Content -Path $LogPath -Encoding utf8
    }
} finally {
    Stop-Job -Job $gpuMon -ErrorAction SilentlyContinue | Out-Null
    Remove-Job -Job $gpuMon -Force -ErrorAction SilentlyContinue | Out-Null
    [WinPowerRemaining]::SetThreadExecutionState([WinPowerRemaining]::ES_CONTINUOUS) | Out-Null
    Write-Host 'Windows uyku kilidi serbest bırakıldı.'
}

exit $exitCode
