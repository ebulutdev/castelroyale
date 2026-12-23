<#
  Kule İttifakı — Arazi, doğa, yapılar ve kıta haritası toplu çizimi (gece boyu çalışabilir, ekran kapanabilir)
  Yarıda kesilirse aynı komut kaldığı varlıktan/mevsimden sürer.

  Kullanım:
    powershell -ExecutionPolicy Bypass -File art\run_ultra_render.ps1
    powershell -ExecutionPolicy Bypass -File art\run_ultra_render.ps1 -Targets "biomes,props3d,blitz_structures" -Only "castle_keep_1"
    powershell -ExecutionPolicy Bypass -File art\run_ultra_render.ps1 -Targets continent -Quality draft -Seasons spring
    … -Force: hepsini baştan · -Since <sayı>: kesilen -Force işini sürdür · -Trial <klasör>: oyuna dokunmadan dene
  Kıta (continent) her mevsim için AYRI Blender işleminde çizilir: 15360 px karede VRAM/RAM birikmez.
#>
param(
    [string]$Targets = "biomes,props3d,blitz_structures,continent",
    [string]$Quality = "ultra",
    [string]$Only = "",
    [string]$Seasons = "spring,summer,autumn,frost,winter",
    [switch]$Night,
    [switch]$Force,
    # Harita yerleşimi: "" / m8 = mevcut 8 kişilik harita; m6, m3, m2 = oranlı küçük haritalar (ayrı klasör)
    [string]$Layout = "",
    [string]$Trial = "",
    [long]$Since = 0
)
$ErrorActionPreference = "Stop"
. (Join-Path $PSScriptRoot 'run_common.ps1')
$list = @($Targets.Split(",") | ForEach-Object { $_.Trim() } | Where-Object { $_ })
$other = @($list | Where-Object { $_ -ne "continent" })
$runs = @()
if ($other.Count -gt 0) {
    $r = $other + "--quality=$Quality"
    if ($Only) { $r += "--only=$Only" }
    $runs += , $r
}
if ($list -contains "continent") {
    foreach ($s in ($Seasons.Split(",") | ForEach-Object { $_.Trim() } | Where-Object { $_ })) {
        $r = @("continent", "--quality=$Quality", "--only=$s")
        if ($Night) { $r += "--night" }
        if ($Layout -and $Layout -ne "m8") { $r += "--layout=$Layout" }
        $runs += , $r
    }
}
exit (Invoke-RenderBatch -Runs $runs -LogFile (Join-Path $PSScriptRoot 'ultra_render.log') -Force:$Force -Since $Since -Trial $Trial -Title 'ARAZİ, YAPI, KITA')
