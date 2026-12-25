@echo off
title Maple Dental Studio demo
cd /d "%~dp0"
if exist ".venv\Scripts\python.exe" goto run
echo First start: installing what the website needs. This takes a few minutes.
py -3.13 -m venv .venv
if errorlevel 1 (
  echo.
  echo Python 3.13 is needed. Get it from https://www.python.org/downloads/ and open this file again.
  pause
  exit /b 1
)
".venv\Scripts\python.exe" -m pip install -q --disable-pip-version-check -r requirements.txt
if errorlevel 1 (
  echo.
  echo The install did not finish. Check your internet connection, delete the .venv folder and try again.
  pause
  exit /b 1
)
:run
".venv\Scripts\python.exe" start.py
pause
