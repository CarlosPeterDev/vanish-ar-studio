; Installing registers "VanishAR Camera" for every app on the PC, which is why setup asks for administrator rights.
!macro customInstall
  ExecWait '"$SYSDIR\regsvr32.exe" /s "$INSTDIR\resources\camera\softcam.dll"' $0
  ${if} $0 != 0
    MessageBox MB_OK "VanishAR was installed, but its camera could not be registered (code $0)." /SD IDOK
  ${endIf}
!macroend

; Uninstalling keeps settings unless the user asks otherwise. Upgrades never ask.
!macro customUnInstall
  ExecWait '"$SYSDIR\regsvr32.exe" /u /s "$INSTDIR\resources\camera\softcam.dll"'
  ${ifNot} ${isUpdated}
    MessageBox MB_YESNO "Also remove VanishAR settings?" /SD IDNO IDNO keep_data
    SetShellVarContext current
    RMDir /r "$APPDATA\VanishAR"
    keep_data:
  ${endIf}
!macroend
