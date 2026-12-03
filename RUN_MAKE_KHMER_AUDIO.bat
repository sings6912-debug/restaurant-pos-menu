@echo off
chcp 65001 >nul
echo ==========================================================
echo   SKM POS - Khmer Speaker Box Audio Generator (29 MP3s)
echo ==========================================================
echo.
python --version >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Python is not installed. Please install Python 3 from python.org first.
    pause
    exit /b 1
)
echo [1/2] Installing edge-tts...
pip install -q edge-tts
echo [2/2] Generating 29 Khmer MP3 files into audio\km\ ...
python generate_khmer_voice_pack.py
echo.
pause
