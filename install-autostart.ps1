$ProjectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$StartBat = Join-Path $ProjectRoot "start-local.bat"
$StartupDir = [Environment]::GetFolderPath("Startup")
$ShortcutPath = Join-Path $StartupDir "DishaMachineryERP.lnk"

$WshShell = New-Object -ComObject WScript.Shell
$Shortcut = $WshShell.CreateShortcut($ShortcutPath)
$Shortcut.TargetPath = $StartBat
$Shortcut.WorkingDirectory = $ProjectRoot
$Shortcut.WindowStyle = 7
$Shortcut.Description = "Disha Machinery Offline-First ERP Server"
$Shortcut.Save()

Write-Host "Auto-start shortcut created at: $ShortcutPath" -ForegroundColor Green
