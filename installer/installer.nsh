!macro customInstall
  IfFileExists "$INSTDIR\resources\install-spicetify.ps1" 0 +2
    nsExec::ExecToLog '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "$INSTDIR\resources\install-spicetify.ps1"'
!macroend
