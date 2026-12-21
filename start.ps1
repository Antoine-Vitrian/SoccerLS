$ErrorActionPreference = 'Stop'
$projectRoot = $PSScriptRoot
Set-Location -LiteralPath $projectRoot
$pythonExe = Join-Path $projectRoot '.venv\Scripts\python.exe'
if (-not (Test-Path -LiteralPath $pythonExe)) {
    python -m venv .venv
    if ($LASTEXITCODE -ne 0) { throw 'Não foi possível criar o ambiente Python. Instale Python 3.12 ou superior.' }
}
& $pythonExe -m pip install -r backend/requirements.txt --quiet
if ($LASTEXITCODE -ne 0) { throw 'Falha ao instalar as dependências Python.' }
Push-Location -LiteralPath (Join-Path $projectRoot 'frontend')
try {
    if (-not (Test-Path -LiteralPath 'node_modules')) {
        npm ci
        if ($LASTEXITCODE -ne 0) { throw 'Falha ao instalar as dependências do frontend.' }
    }
    npm run build
    if ($LASTEXITCODE -ne 0) { throw 'O build do frontend falhou.' }
} finally { Pop-Location }
Write-Host 'SoccerLS: acesse http://127.0.0.1:8001 no navegador. Use Ctrl+C para encerrar.' -ForegroundColor Green
& $pythonExe -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8001
