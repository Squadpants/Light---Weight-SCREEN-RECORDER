@echo off
title REC Recorder — Build Script
color 0A

echo.
echo  ============================================
echo   REC Recorder v1.1.0 — Build Script
echo  ============================================
echo.

:: Check Node
node -v >nul 2>&1
IF %ERRORLEVEL% NEQ 0 (
  echo  [ERROR] Node.js not found. Download from https://nodejs.org
  pause & exit /b 1
)
echo  [OK] Node.js: & node -v

:: Install deps
echo.
echo  [1/3] Installing dependencies...
call npm install
IF %ERRORLEVEL% NEQ 0 ( echo  [ERROR] npm install failed. & pause & exit /b 1 )

:: Install ffmpeg-static if missing
echo.
echo  [2/3] Checking ffmpeg-static...
call npm install ffmpeg-static
IF %ERRORLEVEL% NEQ 0 ( echo  [ERROR] ffmpeg-static install failed. & pause & exit /b 1 )

:: Build
echo.
echo  [3/3] Building .exe...
call npm run build
IF %ERRORLEVEL% NEQ 0 ( echo  [ERROR] Build failed. & pause & exit /b 1 )

echo.
echo  ============================================
echo   BUILD COMPLETE!
echo   Your .exe is in the dist\ folder
echo  ============================================
echo.
explorer dist
pause
