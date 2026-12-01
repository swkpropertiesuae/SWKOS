@echo off
cd /d "%~dp0"
title SWK Properties — Standalone Reception QR Terminal (No Login Required)

if not exist "dist\server\index.mjs" (
    echo Building SWK Properties OS + Standalone Reception QR...
    call npm run build
)

start "" "http://localhost:8080/reception-qr"
node --env-file-if-exists=.env dist/server/index.mjs
