@echo off
title Start DocFlow
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0start-local.ps1"
if errorlevel 1 (
    echo.
    echo DocFlow could not start. See the message above.
    pause
)
