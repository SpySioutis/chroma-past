@echo off
REM ChromaPast one-command starter for Windows.
REM Double-click or run:  start.bat
setlocal EnableDelayedExpansion

cd /d "%~dp0"

set BACKEND_PORT=3001
set FRONTEND_PORT=5173
set MODELS_DIR=backend\models

echo === ChromaPast starter (Windows) ===

REM --- 0) Node.js 18+ (required by Vite + tsx) ---
where node >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Node.js 18+ is required: https://nodejs.org
  exit /b 1
)
for /f "delims=" %%V in ('node -v') do set NODE_VER=%%V
set NODE_VER=%NODE_VER:~1%
for /f "tokens=1 delims=." %%A in ("%NODE_VER%") do set NODE_MAJOR=%%A
if %NODE_MAJOR% LSS 18 (
  echo [ERROR] Found Node %NODE_VER% - need 18+. Update: https://nodejs.org
  exit /b 1
)
echo [ok] Node %NODE_VER%

REM --- uv manages the Python environment and dependencies ---
set "PATH=%PATH%;%USERPROFILE%\.local\bin"
where uv >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Install uv: https://docs.astral.sh/uv/getting-started/installation/
  exit /b 1
)

echo [1/4] Python deps (torch CPU, opencv, numpy)...
set "COLORIZE_PYTHON=%CD%\backend\.venv\Scripts\python.exe"
if not exist "%COLORIZE_PYTHON%" (
  uv venv --allow-existing backend\.venv
  if errorlevel 1 (
    echo [ERROR] Failed to create Python environment.
    exit /b 1
  )
)
"%COLORIZE_PYTHON%" -c "import torch" >nul 2>&1
if errorlevel 1 (
  echo Downloading torch CPU (~200MB)...
  uv pip install --python "%COLORIZE_PYTHON%" --index-url https://download.pytorch.org/whl/cpu torch
  if errorlevel 1 (
    echo [ERROR] torch install failed.
    exit /b 1
  )
) else (
  echo [ok] torch already installed
)
"%COLORIZE_PYTHON%" -c "import cv2, numpy" >nul 2>&1
if errorlevel 1 (
  uv pip install --python "%COLORIZE_PYTHON%" -r backend\requirements.txt
  if errorlevel 1 (
    echo [ERROR] uv install failed.
    exit /b 1
  )
) else (
  echo [ok] cv2+numpy already installed
)

REM --- downloader (curl, else PowerShell) ---
where curl >nul 2>&1
if errorlevel 1 (
  set HAS_CURL=0
) else (
  set HAS_CURL=1
)

echo [2/4] Checking AI models in %MODELS_DIR%...
if not exist "%MODELS_DIR%" mkdir "%MODELS_DIR%"
call :download "https://huggingface.co/piddnad/ddcolor_modelscope/resolve/main/pytorch_model.bin" "%MODELS_DIR%\ddcolor.pt" 800000000
if errorlevel 1 echo [WARN] ddcolor.pt missing - the lighter ECCV16 fallback will be used.
call :download "https://storage.googleapis.com/ailia-models/colorization/colorizer.onnx" "%MODELS_DIR%\colorizer.onnx" 100000000
if errorlevel 1 echo [WARN] colorizer.onnx missing.

echo [3/4] npm install (backend + frontend)...
pushd backend
call npm install --no-audit --no-fund
if errorlevel 1 (
  popd
  exit /b 1
)
popd
pushd frontend
call npm install --no-audit --no-fund
if errorlevel 1 (
  popd
  exit /b 1
)
popd

echo [4/4] Starting...
start "ChromaPast backend" /min /d "%CD%\backend" cmd /c "set PORT=3001 && set MODELS_DIR=./models && npx tsx src/index.ts"

echo Waiting for backend (http://localhost:%BACKEND_PORT%/api/health)...
set READY=0
if %HAS_CURL%==0 (
  echo [WARN] curl not found - skipping health check, waiting 12s instead.
  timeout /t 12 /nobreak >nul
  set READY=1
) else (
  for /L %%I in (1,1,40) do (
    curl.exe -sf http://localhost:%BACKEND_PORT%/api/health >nul 2>&1
    if not errorlevel 1 (
      set READY=1
      goto :backend_up
    )
    timeout /t 2 /nobreak >nul
  )
)
:backend_up
if %READY%==0 (
  echo [ERROR] The backend did not answer. Check the "ChromaPast backend" window.
  exit /b 1
)
if %HAS_CURL%==1 (
  for /f "delims=" %%H in ('curl.exe -s http://localhost:%BACKEND_PORT%/api/health') do set HEALTH=%%H
  echo [ok] Backend: !HEALTH!
) else (
  echo [ok] Backend starting (health check skipped).
)

echo.
echo   Frontend: see the URL printed by Vite
echo   Backend:  http://localhost:%BACKEND_PORT%/api/health
echo   Paste a B^&W image with Ctrl+V (EN/^ΕΛ button switches language^)!
echo   (Press Ctrl+C to stop the frontend; close the backend window to stop it.)
pushd frontend
call npm run dev -- --port %FRONTEND_PORT%
set "FRONTEND_EXIT=%ERRORLEVEL%"
popd
exit /b %FRONTEND_EXIT%

REM ---------- :download url dest min_bytes ----------
:download
set "DL_URL=%~1"
set "DL_DEST=%~2"
set "DL_MIN=%~3"
if exist "%DL_DEST%" (
  for %%F in ("%DL_DEST%") do set DL_SZ=%%~zF
  if !DL_SZ! GEQ %DL_MIN% (
    echo [ok] %~nx2 exists
    exit /b 0
  )
  del "%DL_DEST%"
)
echo Downloading %~nx2 ...
if %HAS_CURL%==1 (
  curl.exe -fL --progress-bar -o "%DL_DEST%" "%DL_URL%"
) else (
  powershell -NoProfile -Command "Invoke-WebRequest -Uri '%DL_URL%' -OutFile '%DL_DEST%'"
)
if not exist "%DL_DEST%" (
  echo [WARN] download failed: %DL_URL%
  exit /b 1
)
for %%F in ("%DL_DEST%") do set DL_SZ=%%~zF
if !DL_SZ! LSS %DL_MIN% (
  echo [WARN] corrupt file, deleting.
  del "%DL_DEST%"
  exit /b 1
)
echo [ok] %~nx2 OK
exit /b 0
