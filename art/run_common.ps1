# Toplu çizim betiklerinin ortak parçası (run_*.ps1 bunu yükler): Blender bulma, uyku kilidi, tek çalışan kilidi,
# hata denetimi, kaldığı yerden yeniden deneme ve bitişte görsel denetim.

$script:Root = Split-Path -Parent $PSScriptRoot

if (-not ('KuleWakeLock' -as [type])) {
    Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class KuleWakeLock {
    [DllImport("kernel32.dll", SetLastError = true)]
    public static extern uint SetThreadExecutionState(uint esFlags);
    public static void On()  { SetThreadExecutionState(0x80000001); }
    public static void Off() { SetThreadExecutionState(0x80000000); }
}
"@
}

function Get-BlenderExe {
    $c = @(Get-ChildItem 'C:\Program Files\Blender Foundation\*\blender.exe' -ErrorAction SilentlyContinue | Sort-Object FullName -Descending | ForEach-Object { $_.FullName })
    $c += @(Get-Command blender -ErrorAction SilentlyContinue | ForEach-Object { $_.Source })
    if ($c.Count -eq 0) { throw 'Blender bulunamadı!' }
    return $c[0]
}

function Write-RenderLog([string]$Text, [string]$Color = 'Gray') {
    Write-Host $Text -ForegroundColor $Color
    # OneDrive ya da Blender dosyayı anlık tutabilir: kayıt satırı için çizimi durdurma
    try { [System.IO.File]::AppendAllText($script:LogFile, $Text + "`r`n", (New-Object System.Text.UTF8Encoding $false)) } catch {}
}

# Tek Blender çalıştırması. Python hatası --python-exit-code ile çıkış koduna yansır (bayraksız Blender 0 döner).
function Invoke-BlenderOnce([string]$Exe, [string[]]$BlenderArgs) {
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = $Exe
    $psi.Arguments = ($BlenderArgs | ForEach-Object { if ($_ -match '\s') { '"' + $_ + '"' } else { $_ } }) -join ' '
    $psi.WorkingDirectory = $script:Root
    $psi.UseShellExecute = $false
    $psi.RedirectStandardOutput = $true
    $psi.RedirectStandardError = $true
    $psi.StandardOutputEncoding = [System.Text.Encoding]::UTF8
    $psi.StandardErrorEncoding = [System.Text.Encoding]::UTF8
    $psi.EnvironmentVariables['PYTHONIOENCODING'] = 'utf-8'
    $proc = [System.Diagnostics.Process]::Start($psi)
    try { $proc.PriorityClass = [System.Diagnostics.ProcessPriorityClass]::BelowNormal } catch {}
    $keep = '^(GPU:|DONE |\[|pack |unit |FOG_NOISE|WISP |FLAMES |SNOW FX|.*Error|.*Exception|.*out of memory)'
    $nextGpu = Get-Date
    try {
        $o = $proc.StandardOutput.ReadLineAsync(); $e = $proc.StandardError.ReadLineAsync()
        $oEnd = $false; $eEnd = $false; $skip = $false
        while (-not ($oEnd -and $eEnd)) {
            $did = $false
            if (-not $oEnd -and $o.IsCompleted) {
                if ($null -eq $o.Result) { $oEnd = $true } else {
                    if ($o.Result -match $keep) { Write-RenderLog $o.Result }
                    $o = $proc.StandardOutput.ReadLineAsync()
                }
                $did = $true
            }
            if (-not $eEnd -and $e.IsCompleted) {
                if ($null -eq $e.Result) { $eEnd = $true } else {
                    # Python uyarısı iki satırdır (ileti + kaynak satırı); ikisi de atlanır
                    if ($e.Result -match 'DeprecationWarning') { $skip = $true }
                    elseif ($skip) { $skip = $false }
                    elseif ($e.Result) { Write-RenderLog $e.Result 'Yellow' }
                    $e = $proc.StandardError.ReadLineAsync()
                }
                $did = $true
            }
            if ((Get-Date) -ge $nextGpu) {
                $nextGpu = (Get-Date).AddSeconds(30)
                try {
                    $g = & nvidia-smi --query-gpu=temperature.gpu,utilization.gpu,memory.used,power.draw --format=csv,noheader 2>$null
                    if ($g) { Write-RenderLog ("[{0:HH:mm:ss}][GPU] {1}" -f (Get-Date), "$g".Trim()) 'DarkGray' }
                } catch {}
            }
            if (-not $did) { Start-Sleep -Milliseconds 80 }
        }
        $proc.WaitForExit()
        return $proc.ExitCode
    } finally {
        # Ctrl+C: Blender arkada yetim kalıp ekran kartını tutmasın (devam kaydı sayesinde iş kaybolmaz)
        if (-not $proc.HasExited) { $proc.Kill() }
    }
}

# Runs: her biri build_assets.py'ye verilecek hedef+seçenek dizisi. Hata olursa aynı iş --resume ile kaldığı yerden denenir.
function Invoke-RenderBatch {
    param([object[]]$Runs, [string]$LogFile, [switch]$Force, [long]$Since = 0, [int]$Retries = 2, [string]$Trial = '', [string]$Title = 'TOPLU ÇİZİM')
    if ($Trial) {
        $Trial = [System.IO.Path]::GetFullPath($Trial)
        New-Item -ItemType Directory -Force $Trial | Out-Null
        $LogFile = Join-Path $Trial 'cizim.log'
    }
    $script:LogFile = $LogFile
    $exe = Get-BlenderExe
    $t0 = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
    if ($Force -and $Since -eq 0) { $Since = $t0 }
    $mutex = New-Object System.Threading.Mutex($false, 'KuleIttifakiRender')
    $own = $false
    try { $own = $mutex.WaitOne(0) } catch [System.Threading.AbandonedMutexException] { $own = $true }
    if (-not $own) { throw 'Başka bir toplu çizim zaten çalışıyor (aynı anda iki Blender manifesti ezer).' }
    $failed = @()
    [KuleWakeLock]::On()
    try {
        Write-RenderLog ("=== $Title · BAŞLANGIÇ {0:yyyy-MM-dd HH:mm:ss} · $exe" -f (Get-Date)) 'Cyan'
        if ($Since -gt 0) { Write-RenderLog "Yarıda kesilirse kaldığı yerden sürdürmek için: -Since $Since" 'Cyan' }
        foreach ($run in $Runs) {
            $a = @('-b', '--python-exit-code', '1', '-P', (Join-Path $script:Root 'art\build_assets.py'), '--') + @($run)
            if ($a -notcontains '--resume') { $a += '--resume' }
            if ($Since -gt 0) { $a += "--since=$Since" }
            if ($Trial) { $a += "--trial=$Trial" }
            $code = 1
            for ($i = 0; $i -le $Retries; $i++) {
                Write-RenderLog ("[RUN] deneme {0}/{1}: {2}" -f ($i + 1), ($Retries + 1), ($run -join ' ')) 'Cyan'
                $code = Invoke-BlenderOnce $exe $a
                if ($code -eq 0) { break }
                Write-RenderLog "[HATA] Blender çıkış kodu $code; tamamlananlar korunur" 'Red'
                Start-Sleep -Seconds 5       # ekran kartı belleği boşalsın
            }
            if ($code -ne 0) { $failed += ($run -join ' ') }      # sıradaki iş (ör. diğer mevsim) yine denenir
        }
    } finally {
        [KuleWakeLock]::Off()
        $mutex.ReleaseMutex(); $mutex.Dispose()
    }
    $check = Invoke-RenderCheck -Since $t0 -Trial $Trial
    if ($failed.Count) { Write-RenderLog ("=== BİTTİ, TAMAMLANAMAYAN: " + ($failed -join ' | ')) 'Red'; return 1 }
    if ($check -ne 0) { Write-RenderLog '=== ÇİZİM BİTTİ AMA GÖRSEL DENETİMDE HATA VAR' 'Red'; return 2 }
    Write-RenderLog ("=== BİTTİ (OK) {0:yyyy-MM-dd HH:mm:ss}" -f (Get-Date)) 'Green'
    return 0
}

function Invoke-RenderCheck([long]$Since = 0, [string]$Trial = '') {
    $man = if ($Trial) { Join-Path $Trial 'assets\manifest.json' } else { Join-Path $script:Root 'client\assets\manifest.json' }
    $py = Get-Command python -ErrorAction SilentlyContinue
    if (-not $py) { Write-RenderLog '[denetim] python bulunamadı, görsel denetim atlandı' 'Yellow'; return 0 }
    $old = $env:PYTHONIOENCODING; $env:PYTHONIOENCODING = 'utf-8'
    $enc = [Console]::OutputEncoding
    try {
        try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch {}
        & $py.Source (Join-Path $script:Root 'art\check_renders.py') $man "--since=$Since" | ForEach-Object { Write-RenderLog $_ }
        return $LASTEXITCODE
    } finally { $env:PYTHONIOENCODING = $old; try { [Console]::OutputEncoding = $enc } catch {} }
}
