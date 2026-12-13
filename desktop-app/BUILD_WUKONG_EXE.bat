@echo off
title WuKong POS 2-in-1 - Build Windows App (.exe)
cd /d "%~dp0"
set CSC_IDENTITY_AUTO_DISCOVERY=false
set WIN_CSC_LINK=
where node >nul 2>nul
if %errorlevel% neq 0 (
    echo [ERROR] Please install Node.js LTS from https://nodejs.org first!
    pause
    exit /b 1
)
echo [1/3] Copying latest WuKong 2-in-1 POS files into desktop-app\www\ ...
if not exist "www" mkdir www
copy /Y "..\pos_2in1_wukong.html" "www\pos_2in1_wukong.html" >nul
if exist "..\wukong_order_sheet_a4.html" copy /Y "..\wukong_order_sheet_a4.html" "www\wukong_order_sheet_a4.html" >nul
copy /Y "..\manifest_2in1.json" "www\manifest_2in1.json" >nul
copy /Y "..\sw_2in1.js" "www\sw_2in1.js" >nul
copy /Y "..\icon-192.png" "www\icon-192.png" >nul
copy /Y "..\icon-512.png" "www\icon-512.png" >nul

if not exist "node_modules" (
    echo [2/3] Installing Electron dependencies...
    call npm install
)
echo [3/3] Building WuKong POS 2-in-1 Windows .exe (Setup + Portable)...
call npm run build
echo.
echo ======================================================
echo DONE! Your WuKong .exe files are inside: desktop-app\dist\
echo ======================================================
explorer dist
pause
