# Disha Machinery — Local Offline Setup & Windows `.exe` Guide

## 1. Prerequisite on Shop Computer (Windows)
- Install **MongoDB Community Server** (`https://www.mongodb.com/try/download/community`) running on `127.0.0.1:27017`.
  - Uses 100% local database & local system storage (`backend/src/public/uploads` and `backend/src/public/download`). No MongoDB Atlas required.

---

## 2. Build Windows Installer (`.exe`) — Best for Client Delivery
Run these commands once on your build machine (requires Node.js 20+):
```powershell
cd frontend
npm install
npm run build

cd ..\backend
npm install
npm install qrcode --save

cd ..\desktop
npm install
npm run build:exe
```
This generates **`desktop\dist\Disha Machinery ERP Setup 1.0.0.exe`**.
- Install it on the shop Windows PC — it creates a Desktop & Start Menu shortcut and runs in its own native window (no Node.js or Chrome required on the client PC, only MongoDB Community).

---

## 3. Quick Script Setup (Without Building `.exe`)
If Node.js 20+ is installed on the shop PC, run:
```powershell
powershell -ExecutionPolicy Bypass -File .\setup-local.ps1
```
Then double-click **`Disha Machinery ERP`** on the Desktop (or `start-local.bat`).
Optional boot auto-start: `powershell -ExecutionPolicy Bypass -File .\install-autostart.ps1`.
