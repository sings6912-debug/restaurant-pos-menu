@echo off
title SKM POS - Build Windows EXE (v2 Fixed)
echo ========================================================
echo   SKM POS Desktop (.exe) Builder - v2 (No Admin Needed)
echo ========================================================
echo.

where node >nul 2>nul
if %errorlevel% neq 0 (
    echo [ERROR] Node.js not found! Please install Node.js LTS from https://nodejs.org
    pause
    exit /b 1
)

rem Disable code-signing discovery to prevent winCodeSign symlink error on Windows
set CSC_IDENTITY_AUTO_DISCOVERY=false
set WIN_CSC_LINK=

echo [1/3] Cleaning old broken winCodeSign cache (if any)...
if exist "%LOCALAPPDATA%\electron-builder\Cache\winCodeSign" (
    rmdir /s /q "%LOCALAPPDATA%\electron-builder\Cache\winCodeSign" >nul 2>nul
)

echo [2/3] Installing dependencies (npm install)...
call npm install
if %errorlevel% neq 0 (
    echo [ERROR] npm install failed! Please check your internet connection.
    pause
    exit /b 1
)

echo.
echo [3/3] Building Windows .EXE (Setup + Portable)...
call npm run build
if %errorlevel% neq 0 (
    echo [ERROR] Build failed! Try right-clicking BUILD_EXE.bat and choose "Run as administrator".
    pause
    exit /b 1
)

echo.
echo ========================================================
echo   SUCCESS! Your .EXE files are ready in the "dist" folder
echo ========================================================
explorer dist
pause
