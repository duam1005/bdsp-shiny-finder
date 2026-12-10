@echo off
rem BDSP Shiny Finder - Windows launcher (PC webcam mode)
rem Double-click: checks Node.js, installs packages once, builds, and opens http://127.0.0.1:4173/ in the browser.
rem localhost counts as a secure address, so the camera (Camo / Iriun / OBS virtual camera) works without HTTPS.
chcp 65001 >nul
setlocal
cd /d "%~dp0"
title BDSP Shiny Finder (PC)

where node >nul 2>nul
if errorlevel 1 goto nonode
node -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a>22||(a===22&&b>=12)?0:1)"
if errorlevel 1 goto oldnode

if exist node_modules\.bin\vite.cmd goto run
echo 처음 실행: 필요한 패키지를 설치합니다. 1~2분 걸립니다...
call npm ci
if errorlevel 1 goto installfail

:run
echo.
echo 앱을 준비하는 중입니다. 잠시 뒤 브라우저가 열립니다: http://127.0.0.1:4173/
echo 기본 브라우저가 Chrome/Edge가 아니면 위 주소를 Chrome 또는 Edge에 붙여 넣으세요.
echo 이 창을 닫으면 앱이 꺼집니다. 사용하는 동안 열어 두세요.
echo.
call npm run pc
pause
exit /b 0

:nonode
echo.
echo [!] Node.js가 설치되어 있지 않습니다.
echo     https://nodejs.org 에서 LTS 버전을 설치한 뒤 이 파일을 다시 실행하세요. 22.12 이상이 필요합니다.
start "" https://nodejs.org/
pause
exit /b 1

:oldnode
echo.
echo [!] Node.js 버전이 낮습니다. 22.12 이상이 필요합니다. 현재 버전:
node -v
echo     https://nodejs.org 에서 LTS 버전으로 업데이트하세요.
pause
exit /b 1

:installfail
echo.
echo [!] 패키지 설치에 실패했습니다. 인터넷 연결을 확인하고 다시 실행하세요.
pause
exit /b 1
