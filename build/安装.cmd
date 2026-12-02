@echo off
chcp 65001 >nul
title 安装 馨月的小说工坊
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0安装.ps1" %*
