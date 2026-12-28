# Disha Machinery — Offline Desktop `.exe` Setup Guide

## Zero Database Setup Required (SQLite Built-In)
- The desktop app uses an embedded **SQLite** database (`disha-machinary.db`) stored in `%APPDATA%\Disha Machinery ERP\`.
- **No MongoDB, no Node.js, and no Chrome** need to be installed on the client's shop PC.

---

## Build the Windows `.exe` Installer
Run in PowerShell inside the project root:
```powershell
cd frontend; npm install; npm run build; cd ..\backend; npm install; cd ..\desktop; npm install; npm run build:exe; explorer dist
```
This generates **`desktop\dist\Disha Machinery ERP Setup 1.0.0.exe`**.

---

## Client PC Installation (1 Step)
1. Double-click **`Disha Machinery ERP Setup 1.0.0.exe`** → **Next** → **Install**.
2. Open **Disha Machinery ERP** from the Desktop shortcut.
3. Log in with **`admin@admin.com`** / **`admin123`**.
