@echo off
rem Runs a command where Blood, the libraries of Windows and a clang are found. Copied to the machine by scripts/windows.py.
chcp 65001 >nul
for /f "usebackq delims=" %%d in (`"%ProgramFiles(x86)%\Microsoft Visual Studio\Installer\vswhere.exe" -latest -products * -property installationPath`) do call "%%d\VC\Auxiliary\Build\vcvars64.bat" >nul
for /d %%d in ("%LOCALAPPDATA%\Microsoft\WinGet\Packages\MartinStorsjo.LLVM-MinGW*") do for /d %%e in ("%%d\llvm-mingw-*") do set "PATH=%%e\bin;%PATH%"
rem Blood links with lld-link, which llvm-mingw has only by the name ld.lld. The program goes by what it is called.
if not exist "%~dp0bin\lld-link.exe" for %%f in (ld.lld.exe) do if not "%%~$PATH:f"=="" (mkdir "%~dp0bin" 2>nul & copy /y "%%~$PATH:f" "%~dp0bin\lld-link.exe" >nul)
set "PATH=%~dp0bin;%~dp0blood\bin;%LOCALAPPDATA%\Programs\Blood\bin;%PATH%"
rem A program that is linked for a test is large, and there is more room beside the checkout than on the disk of the system.
if not exist "%~dp0tmp" mkdir "%~dp0tmp"
set "TEMP=%~dp0tmp"
set "TMP=%~dp0tmp"
rem So for all that Blood keeps, which goes when the checkout does. Blood takes no folder within a checkout: the workspace that windows.py
rem sends is one of its own by its mark, and this is beside it.
if exist "%~dp0ws\.git" set "BLOOD_CACHE_DIR=%~dp0.blood"
set BLOOD_CALLS=off
%*