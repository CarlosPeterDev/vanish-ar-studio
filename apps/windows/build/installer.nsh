; Uninstalling keeps settings unless the user asks otherwise. Upgrades never ask.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    MessageBox MB_YESNO "Also remove VanishAR settings?" /SD IDNO IDNO keep_data
    SetShellVarContext current
    RMDir /r "$APPDATA\VanishAR"
    keep_data:
  ${endIf}
!macroend
