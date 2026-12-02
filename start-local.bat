@echo off
title NIGHT WATCH - G0153 Local Server
echo Starting local HTTP server for NIGHT WATCH - G0153 on http://localhost:8080 ...
start "" "http://localhost:8080"
python -m http.server 8080
pause
