@echo off
title SignLink Campus - AWS ShipIt Challenge Edition
cd /d "%~dp0"
echo.
echo ============================================================
echo   SignLink Campus - Two-Way AI Sign Language Platform
echo   AWS ShipIt Challenge Edition (Techfest, IIT Bombay)
echo ============================================================
echo.
echo Starting unified FastAPI server at http://localhost:8000 ...
echo Press Ctrl+C in this window to stop.
echo.
start "" "http://localhost:8000"
python app.py
pause
