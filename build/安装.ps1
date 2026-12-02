# 馨月的小说工坊 —— 安装脚本
# 不用 NSIS：NSIS 安装器在本机会因为临时文件写入失败而中止，而且未签名的 exe 会被 SmartScreen 拦截。
# .cmd/.ps1 不触发 SmartScreen，行为也完全可预期。
param(
  [string]$Dir = "$env:LOCALAPPDATA\Programs\馨月的小说工坊",
  [switch]$Portable,
  [switch]$Uninstall
)

$ErrorActionPreference = 'Stop'
$AppName = '馨月的小说工坊'
$ExeName = 'XinyueNovelStudio.exe'
$Source = $PSScriptRoot
$RegKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\XinyueNovelStudio'

function New-Shortcut($path, $target, $args, $workdir, $icon) {
  $ws = New-Object -ComObject WScript.Shell
  $lnk = $ws.CreateShortcut($path)
  $lnk.TargetPath = $target
  if ($args) { $lnk.Arguments = $args }
  $lnk.WorkingDirectory = $workdir
  if ($icon) { $lnk.IconLocation = $icon }
  $lnk.Description = '馨月的小说工坊 —— 长篇 / 短篇 / 微头条写作工具'
  $lnk.Save()
}

function Remove-Shortcuts {
  foreach ($p in @(
    (Join-Path ([Environment]::GetFolderPath('Desktop')) "$AppName.lnk"),
    (Join-Path ([Environment]::GetFolderPath('Programs')) "$AppName\$AppName.lnk"),
    (Join-Path ([Environment]::GetFolderPath('Programs')) "$AppName\卸载 $AppName.lnk")
  )) { if (Test-Path $p) { Remove-Item $p -Force } }
  $menu = Join-Path ([Environment]::GetFolderPath('Programs')) $AppName
  if (Test-Path $menu) { Remove-Item $menu -Recurse -Force -ErrorAction SilentlyContinue }
}

if ($Uninstall) {
  Write-Host "正在卸载 $AppName ..." -ForegroundColor Cyan
  Get-Process -Name 'XinyueNovelStudio' -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
  Start-Sleep -Milliseconds 500
  Remove-Shortcuts
  if (Test-Path $RegKey) { Remove-Item $RegKey -Recurse -Force }
  if (Test-Path $Dir) { Remove-Item $Dir -Recurse -Force -ErrorAction SilentlyContinue }
  Write-Host '已卸载。你的作品数据在 %APPDATA%\馨月的小说工坊，没有被删除。' -ForegroundColor Green
  exit 0
}

if ($Portable) {
  Write-Host "便携模式：直接运行 $Source\$ExeName" -ForegroundColor Cyan
  Write-Host '（双击同目录下的「启动-馨月的小说工坊.cmd」即可，不要直接双击 exe）'
  exit 0
}

$srcExe = Join-Path $Source $ExeName
if (-not (Test-Path $srcExe)) {
  Write-Host "找不到 $ExeName。请把本脚本和它放在同一个目录（也就是解压出来的那个文件夹）。" -ForegroundColor Red
  Read-Host '按回车退出'
  exit 1
}
if ($Source -eq $Dir) {
  Write-Host '已经在目标目录里了，跳过复制。' -ForegroundColor Yellow
} else {
  Write-Host "正在安装到 $Dir ..." -ForegroundColor Cyan
  Get-Process -Name 'XinyueNovelStudio' -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
  Start-Sleep -Milliseconds 500
  if (Test-Path $Dir) { Remove-Item $Dir -Recurse -Force -ErrorAction SilentlyContinue }
  New-Item -ItemType Directory -Path $Dir -Force | Out-Null
  # 整目录复制（含 resources / locales）
  Copy-Item -Path (Join-Path $Source '*') -Destination $Dir -Recurse -Force
}

$target = Join-Path $Dir $ExeName
$icon = "$target,0"
New-Shortcut (Join-Path ([Environment]::GetFolderPath('Desktop')) "$AppName.lnk") $target '--no-sandbox' $Dir $icon
$menu = Join-Path ([Environment]::GetFolderPath('Programs')) $AppName
New-Item -ItemType Directory -Path $menu -Force | Out-Null
New-Shortcut (Join-Path $menu "$AppName.lnk") $target '--no-sandbox' $Dir $icon
New-Shortcut (Join-Path $menu "卸载 $AppName.lnk") 'powershell.exe' "-NoProfile -ExecutionPolicy Bypass -File `"$Dir\安装.ps1`" -Uninstall -Dir `"$Dir`"" $Dir $icon

# 注册到「应用和功能」
New-Item -Path $RegKey -Force | Out-Null
Set-ItemProperty -Path $RegKey -Name DisplayName -Value $AppName
$displayVersion = (Get-Item $target).VersionInfo.ProductVersion
if (-not $displayVersion) { $displayVersion = '0.1.5' }
Set-ItemProperty -Path $RegKey -Name DisplayVersion -Value $displayVersion
Set-ItemProperty -Path $RegKey -Name Publisher -Value '馨月的小说工坊'
Set-ItemProperty -Path $RegKey -Name DisplayIcon -Value $icon
Set-ItemProperty -Path $RegKey -Name InstallLocation -Value $Dir
Set-ItemProperty -Path $RegKey -Name UninstallString -Value "powershell.exe -NoProfile -ExecutionPolicy Bypass -File `"$Dir\安装.ps1`" -Uninstall -Dir `"$Dir`""
Set-ItemProperty -Path $RegKey -Name QuietUninstallString -Value "powershell.exe -NoProfile -ExecutionPolicy Bypass -File `"$Dir\安装.ps1`" -Uninstall -Dir `"$Dir`""
Set-ItemProperty -Path $RegKey -Name NoModify -Value 1 -Type DWord
Set-ItemProperty -Path $RegKey -Name NoRepair -Value 1 -Type DWord
Set-ItemProperty -Path $RegKey -Name EstimatedSize -Value ([int]((Get-ChildItem $Dir -Recurse -File | Measure-Object Length -Sum).Sum / 1KB)) -Type DWord

Write-Host ''
Write-Host "安装完成！" -ForegroundColor Green
Write-Host "  安装位置：$Dir"
Write-Host '  桌面和开始菜单都有了快捷方式，直接双击就能用。'
Write-Host '  卸载：开始菜单 → 馨月的小说工坊 → 卸载馨月的小说工坊（或系统「应用和功能」）' -ForegroundColor DarkGray
Write-Host ''
Read-Host '按回车退出'