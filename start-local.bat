@echo off
title Disha Machinery - Local ERP Server
cd /d "%~dp0backend"

echo ==================================================
echo   Starting Disha Machinery Local Server...
echo   App URL: http://localhost:5001
echo ==================================================

start "" cmd /c "timeout /t 3 >nul && (start chrome --app=http://localhost:5001 2>nul || start http://localhost:5001)"
node src/server.js
pause
