@echo off
chcp 65001 >nul
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0create-chrome-shortcut.ps1" -ProfileDirectory "Default" -ShortcutName "Nexo Chrome"
pause
