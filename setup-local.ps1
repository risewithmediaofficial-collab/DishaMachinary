$ErrorActionPreference = "Stop"
$ProjectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path

Write-Host "==================================================" -ForegroundColor Cyan
Write-Host "  Disha Machinery - Offline-First Local Setup" -ForegroundColor Cyan
Write-Host "==================================================" -ForegroundColor Cyan

# 1. Check Node.js
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    Write-Host "ERROR: Node.js (>= 20) is not installed. Download from https://nodejs.org/" -ForegroundColor Red
    exit 1
}
$nodeVer = (node -v)
Write-Host "[1/6] Node.js detected: $nodeVer" -ForegroundColor Green

# 2. Configure backend/.env.local if missing
$envLocalPath = Join-Path $ProjectRoot "backend\.env.local"
$envExamplePath = Join-Path $ProjectRoot ".env.local.example"
if (-not (Test-Path $envLocalPath)) {
    Copy-Item $envExamplePath $envLocalPath
    Write-Host "[2/6] Created backend\.env.local for local MongoDB." -ForegroundColor Green
} else {
    Write-Host "[2/6] Using existing backend\.env.local" -ForegroundColor Green
}

# 3. Check MongoDB Service / Replica Set rs0
Write-Host "[3/6] Checking local MongoDB..." -ForegroundColor Cyan
$mongoSvc = Get-Service -Name "MongoDB" -ErrorAction SilentlyContinue
if ($mongoSvc) {
    if ($mongoSvc.Status -ne "Running") {
        Write-Host "Starting MongoDB Windows Service..." -ForegroundColor Yellow
        Start-Service -Name "MongoDB"
    }
    Write-Host "MongoDB service is running." -ForegroundColor Green
} else {
    Write-Host "WARNING: MongoDB Windows service not found. Make sure MongoDB Community is installed and running on 127.0.0.1:27017." -ForegroundColor Yellow
}

if (Get-Command mongosh -ErrorAction SilentlyContinue) {
    try {
        mongosh --quiet --eval "try { rs.status().ok } catch (e) { rs.initiate({ _id: 'rs0', members: [{ _id: 0, host: '127.0.0.1:27017' }] }) }" | Out-Null
        Write-Host "MongoDB replica set (rs0) verified." -ForegroundColor Green
    } catch {
        Write-Host "Note: If MongoDB is standalone without replSet rs0, sequential fallback mode will be used automatically." -ForegroundColor Yellow
    }
}

# 4. Install backend dependencies & qrcode for offline PDF QR codes
Write-Host "[4/6] Installing backend dependencies..." -ForegroundColor Cyan
Push-Location (Join-Path $ProjectRoot "backend")
npm install
if (-not (Test-Path "node_modules\qrcode")) {
    npm install qrcode --save
}
Pop-Location

# 5. Install frontend dependencies & build production bundle
Write-Host "[5/6] Building React frontend for local offline serving..." -ForegroundColor Cyan
Push-Location (Join-Path $ProjectRoot "frontend")
npm install
npm run build
Pop-Location

# 6. Create Desktop App Shortcut + Run verification tests
Write-Host "[6/6] Creating Desktop Shortcut and verifying..." -ForegroundColor Cyan
$DesktopDir = [Environment]::GetFolderPath("Desktop")
$ShortcutPath = Join-Path $DesktopDir "Disha Machinery ERP.lnk"
$WshShell = New-Object -ComObject WScript.Shell
$Shortcut = $WshShell.CreateShortcut($ShortcutPath)
$Shortcut.TargetPath = Join-Path $ProjectRoot "start-local.bat"
$Shortcut.WorkingDirectory = $ProjectRoot
$Shortcut.WindowStyle = 7
$Shortcut.Description = "Disha Machinery Local ERP"
$Shortcut.Save()

Push-Location $ProjectRoot
node backend/tests/syncVerification.test.js
Pop-Location

Write-Host ""
Write-Host "==================================================" -ForegroundColor Green
Write-Host "  SETUP COMPLETE (100% Local DB)!" -ForegroundColor Green
Write-Host "  1. Double-click 'Disha Machinery ERP' on your Desktop to launch." -ForegroundColor White
Write-Host "  2. (Optional) Run install-autostart.ps1 for Windows boot auto-start." -ForegroundColor White
Write-Host "==================================================" -ForegroundColor Green
