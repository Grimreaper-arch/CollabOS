@echo off
title CollabOS - Connect Gmail
cd /d "%~dp0"

echo.
echo   This lets CollabOS send email (verification codes, invitations, receipts)
echo   from your Gmail account through the Gmail API. You only do this once.
echo.
echo   CollabOS will be stopped while this runs.
echo.
pause

call "%~dp0Stop CollabOS.bat"

pushd backend
call npm run gmail-auth --silent
popd

echo.
echo   Start CollabOS again with "Start CollabOS.bat".
pause
