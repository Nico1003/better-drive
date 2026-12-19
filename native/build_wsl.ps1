# Baut die Kombi-Werkzeuge lokal in WSL (native/build_wsl.sh), statt ueber die Action "Kombi-Werkzeuge bauen".
# Aufruf:  powershell -File native\build_wsl.ps1          mit den Tests von cluster-render
#          powershell -File native\build_wsl.ps1 -NoTest  ohne
# Braucht WSL mit der Distribution $Distro und darin Docker Engine, make und Node ab 10 (siehe docs/m_cluster.md).
param([switch]$NoTest, [string]$Distro = 'Ubuntu-24.04')
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$test = if ($NoTest) { '0' } else { '1' }
$env:WSL_UTF8 = '1'
wsl.exe -d $Distro -u root --cd $repo -- env MK_TEST=$test bash native/build_wsl.sh
if ($LASTEXITCODE -ne 0) { Write-Error "Bau fehlgeschlagen (exit $LASTEXITCODE)" }
Write-Host 'fertig: tools/cluster-render, tools/waze-on-cluster und mgu-repo.json pruefen und committen'
