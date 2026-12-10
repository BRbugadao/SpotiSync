@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js 22 ou superior nao encontrado. & echo Instale em https://nodejs.org/ e tente novamente. & pause & exit /b 1)
where npm >nul 2>nul || (echo npm nao encontrado. & pause & exit /b 1)
echo.
echo [1/2] Instalando dependencias...
call npm install --no-audit --no-fund
if errorlevel 1 goto failed
echo.
echo [2/2] Compilando instalador SpotiSync...
call npm run dist
if errorlevel 1 goto failed
echo.
echo Instalador criado na pasta release.
explorer "%~dp0release"
pause
exit /b 0
:failed
echo.
echo A compilacao falhou. Leia as mensagens acima.
pause
exit /b 1
