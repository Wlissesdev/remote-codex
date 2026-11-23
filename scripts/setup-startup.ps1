# Registra o Remote Codex para iniciar automaticamente quando o usuario fizer logon no Windows.
# Para remover depois: Unregister-ScheduledTask -TaskName RemoteCodex
$ErrorActionPreference = "Stop"

$root = Split-Path $PSScriptRoot -Parent
$taskName = "RemoteCodex"

$action = New-ScheduledTaskAction -Execute "npm.cmd" -Argument "start" -WorkingDirectory $root
$trigger = New-ScheduledTaskTrigger -AtLogOn
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable

Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Settings $settings `
  -Description "Inicia o servidor do Remote Codex no logon." -Force | Out-Null

Write-Host "Tarefa '$taskName' registrada com sucesso." -ForegroundColor Green
Write-Host "Para remover: Unregister-ScheduledTask -TaskName $taskName"
