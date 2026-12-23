<#
  Kule İttifakı — Kalan varlıklar: ikon, arayüz, sis, alev, kar, dekor, tutam
  Her hedef bitince kaydedilir; yarıda kesilirse aynı komut kalan hedeflerden sürer.
#>
param(
    [string]$Targets = "icons,ui,clouds,flames,snowfx,props,tufts",
    [string]$Quality = "ultra",
    [string]$Trial = "",
    [long]$Since = 0,
    [switch]$Force
)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'run_common.ps1')
$run = @($Targets.Split(",") | ForEach-Object { $_.Trim() } | Where-Object { $_ }) + "--quality=$Quality"
exit (Invoke-RenderBatch -Runs @(, $run) -LogFile (Join-Path $PSScriptRoot 'remaining_ultra.log') -Force:$Force -Since $Since -Trial $Trial -Title 'KALAN VARLIKLAR')
