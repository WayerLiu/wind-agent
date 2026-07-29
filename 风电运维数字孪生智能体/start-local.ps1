$ErrorActionPreference = "Stop"
$env:PYTHONUTF8 = "1"
Write-Host "Starting Wind Ops Digital Twin at http://127.0.0.1:8090" -ForegroundColor Cyan
python -m service.twin_api
