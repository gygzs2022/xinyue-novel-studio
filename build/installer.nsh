; 本机（以及部分企业环境下）Chromium 沙箱初始化会以 STATUS_BREAKPOINT 崩溃。
; 这个崩溃发生在主进程脚本执行之前，所以没法在代码里关闭，只能由启动参数决定。
; 因此：关掉 electron-builder 自带的快捷方式，改由这里带 --no-sandbox 创建。

!macro customInstall
  CreateShortCut "$DESKTOP\馨月的小说工坊.lnk" "$INSTDIR\XinyueNovelStudio.exe" "--no-sandbox" "$INSTDIR\XinyueNovelStudio.exe" 0
  CreateDirectory "$SMPROGRAMS\馨月的小说工坊"
  CreateShortCut "$SMPROGRAMS\馨月的小说工坊\馨月的小说工坊.lnk" "$INSTDIR\XinyueNovelStudio.exe" "--no-sandbox" "$INSTDIR\XinyueNovelStudio.exe" 0
  CreateShortCut "$SMPROGRAMS\馨月的小说工坊\卸载馨月的小说工坊.lnk" "$INSTDIR\Uninstall 馨月的小说工坊.exe"
!macroend

!macro customUnInstall
  Delete "$DESKTOP\馨月的小说工坊.lnk"
  Delete "$SMPROGRAMS\馨月的小说工坊\馨月的小说工坊.lnk"
  Delete "$SMPROGRAMS\馨月的小说工坊\卸载馨月的小说工坊.lnk"
  RMDir "$SMPROGRAMS\馨月的小说工坊"
!macroend
