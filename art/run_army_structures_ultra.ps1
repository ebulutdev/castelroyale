<#
  Kule İttifakı — Asker, süvari, kale, duvar, kule, kamp ve kart toplu çizimi
  Yarıda kesilirse aynı komut kaldığı varlıktan (birlikte: kaldığı kareden) sürer.

  Kullanım:
    powershell -ExecutionPolicy Bypass -File art\run_army_structures_ultra.ps1
    powershell -ExecutionPolicy Bypass -File art\run_army_structures_ultra.ps1 -Targets units -Only soldier_red,soldier_blue
    … -Force: hepsini baştan · -Since <sayı>: kesilen -Force işini sürdür · -Trial <klasör>: oyuna dokunmadan dene
#>
param(
    [string]$Targets = "barriers,camps,towers,cards,units",
    [string]$Quality = "ultra",
    [string]$Only = "",
    [string]$Trial = "",
    [long]$Since = 0,
    [switch]$Force
)
$ErrorActionPreference = "Stop"
. (Join-Path $PSScriptRoot 'run_common.ps1')
$run = @($Targets.Split(",") | ForEach-Object { $_.Trim() } | Where-Object { $_ }) + "--quality=$Quality"
if ($Only) { $run += "--only=$Only" }
exit (Invoke-RenderBatch -Runs @(, $run) -LogFile (Join-Path $PSScriptRoot 'ultra_render.log') -Force:$Force -Since $Since -Trial $Trial -Title 'ORDU, KALE, DUVAR, KAMP')
