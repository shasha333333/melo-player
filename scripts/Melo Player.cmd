@echo off
setlocal
title Melo Player
cd /d "%~dp0.." || exit /b 1
set "url=http://localhost:5173/"

rem Reuse an existing player without switching the browser's storage origin.
node -e "fetch(process.env.url,{signal:AbortSignal.timeout(2000),redirect:'error'}).then(async r=>process.exit(r.ok && (await r.text()).includes('<title>Melo Player</title>') ? 0 : 1)).catch(()=>process.exit(1))"
if not errorlevel 1 (
  start "" "%url%"
  exit /b 0
)

if not exist "node_modules\vite\bin\vite.js" (
  echo Run npm ci in the project folder first.
  pause
  exit /b 1
)
node node_modules\vite\bin\vite.js --port 5173 --strictPort --open
if errorlevel 1 pause
