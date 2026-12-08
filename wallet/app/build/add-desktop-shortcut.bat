@echo off
rem Puts a "Nostra Wallet" shortcut with the wallet's icon on your desktop. Run it once.
cd /d "%~dp0"
powershell -NoProfile -Command "$s=(New-Object -ComObject WScript.Shell).CreateShortcut([Environment]::GetFolderPath('Desktop')+'\Nostra Wallet.lnk');$s.TargetPath='%~dp0Nostra Wallet.bat';$s.WorkingDirectory='%~dp0';$s.IconLocation='%~dp0Nostra Wallet.ico';$s.WindowStyle=7;$s.Save()"
echo A "Nostra Wallet" shortcut is on your desktop.
pause
