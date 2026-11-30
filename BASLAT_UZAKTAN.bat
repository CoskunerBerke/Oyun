@echo off
chcp 65001 >nul
title İkimiz — Uzaktan Oyun Başlatıcı
cd /d "%~dp0"
echo.
echo  İkimiz oyun sunucusu ve telefon erişim linki başlatılıyor...
echo.
node scripts\share.js
pause
