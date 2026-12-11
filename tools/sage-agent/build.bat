@echo off
setlocal EnableExtensions
cd /d "%~dp0"
echo === Building Greenway Sage Agent (x86, .NET Framework 4.x) ===

set "API_DIR=%ProgramFiles(x86)%\Sage\Peachtree\API"
if not exist "%API_DIR%\Sage.Peachtree.API.dll" (
  echo ERROR: Sage.Peachtree.API.dll not found in "%API_DIR%".
  echo Sage 50 must be installed on THIS machine. If it lives elsewhere, edit API_DIR at the top of build.bat.
  pause & exit /b 10
)
set "FW=%WINDIR%\Microsoft.NET\Framework\v4.0.30319"
if not exist "%FW%\csc.exe" (
  echo ERROR: %FW%\csc.exe missing - install .NET Framework 4.8.
  pause & exit /b 11
)

if not exist dist mkdir dist
"%FW%\csc.exe" /nologo /optimize+ /platform:x86 /target:winexe /out:dist\GreenwaySageAgent.exe ^
  /r:"%API_DIR%\Sage.Peachtree.API.dll" ^
  /r:"%API_DIR%\Sage.Peachtree.API.Resolver.dll" ^
  /r:System.dll /r:System.Core.dll /r:System.Drawing.dll /r:System.Windows.Forms.dll /r:System.Security.dll ^
  /r:"%FW%\System.Web.Extensions.dll" ^
  GreenwaySageAgent.cs
if errorlevel 1 (
  echo.
  echo BUILD FAILED. Copy the error lines above and send them to the back-office assistant.
  pause & exit /b 12
)
echo.
echo Built dist\GreenwaySageAgent.exe
echo Next: run it, paste the pairing code + Sage application ID + company name, then "Check Sage access".
pause
