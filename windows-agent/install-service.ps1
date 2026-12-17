# Registers ApplyWizz Print Agent as an auto-start Windows Scheduled Task
# Run in an elevated PowerShell prompt inside the windows-agent directory.

$AgentDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$PythonExe = Join-Path $AgentDir ".venv\Scripts\python.exe"
$AgentScript = Join-Path $AgentDir "agent.py"

if (-not (Test-Path $PythonExe)) {
  Write-Error "Virtual environment not found at $PythonExe. Run: python -m venv .venv && .\.venv\Scripts\pip install -r requirements.txt"
  exit 1
}

$Action = New-ScheduledTaskAction -Execute $PythonExe -Argument "`"$AgentScript`"" -WorkingDirectory $AgentDir
$Trigger = New-ScheduledTaskTrigger -AtStartup
$Settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1)
$Principal = New-ScheduledTaskPrincipal -UserId "SYSTEM" -LogonType ServiceAccount -RunLevel Highest

Register-ScheduledTask -TaskName "ApplyWizzPrintAgent" -Action $Action -Trigger $Trigger -Settings $Settings -Principal $Principal -Force
Start-ScheduledTask -TaskName "ApplyWizzPrintAgent"
Write-Host "ApplyWizzPrintAgent registered and started!"
