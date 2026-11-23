# Configura o Tailscale Serve para expor o Remote Codex em HTTPS dentro da sua tailnet
# (rede privada do Tailscale), sem abrir portas para a internet pública.
$ErrorActionPreference = "Stop"

Write-Host "Remote Codex - configuracao do Tailscale" -ForegroundColor Cyan

if (-not (Get-Command tailscale -ErrorAction SilentlyContinue)) {
  Write-Host "Tailscale nao encontrado. Instale em: https://tailscale.com/download/windows" -ForegroundColor Yellow
  exit 1
}

$root = Split-Path $PSScriptRoot -Parent
$envFile = Join-Path $root ".env"
$port = "8765"
if (Test-Path $envFile) {
  $match = Select-String -Path $envFile -Pattern '^PORT=(.+)$'
  if ($match) { $port = $match.Matches[0].Groups[1].Value.Trim() }
}

Write-Host "Expondo http://127.0.0.1:$port via Tailscale Serve (HTTPS na tailnet)..."
tailscale serve --bg --https=443 "http://127.0.0.1:$port"

Write-Host ""
Write-Host "Pronto. Veja a URL gerada com:" -ForegroundColor Green
Write-Host "  tailscale serve status"
Write-Host "Copie a URL HTTPS (https://<host>.ts.net) e defina em .env como PUBLIC_URL."
