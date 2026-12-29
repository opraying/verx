@echo off
rem Runs the tests with a tag of a package, on the screen of whoever is logged in: show.ps1 calls it with PACKAGE,TAG.
call "%~dp0env.cmd" cmd /c "cd /d %~dp0ws && blood test %1 --tag %2"
