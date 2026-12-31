@echo off
title Configure DocFlow Email
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0configure-email.ps1"
if errorlevel 1 (
    echo.
    echo Email setup could not be completed. See the message above.
    pause
)
