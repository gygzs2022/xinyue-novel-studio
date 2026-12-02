@echo off
chcp 65001 >nul
rem 便携版启动器：本机 Chromium 沙箱初始化会崩溃，所以带上环境变量。
set ELECTRON_DISABLE_SANDBOX=1
start "" "%~dp0XinyueNovelStudio.exe"
