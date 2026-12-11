@echo off
chcp 65001 >nul
setlocal EnableExtensions DisableDelayedExpansion
cd /d "%~dp0"
title 圣诞树礼物 - 一键发布

set "INPUT=%~1"
if defined INPUT goto check_input

echo.
echo ============================================
echo   圣诞树礼物 - 一键发布
echo ============================================
echo.
echo 把客户生成的 HTML 文件拖到这里，然后按回车。
echo.
set /p "INPUT=文件路径: "
if not defined INPUT goto err_no_input

:check_input
set "INPUT=%INPUT:"=%"
if not exist "%INPUT%" goto err_bad_input
for %%F in ("%INPUT%") do set "INPUT=%%~fF"
for %%F in ("%INPUT%") do set "EXT=%%~xF"
if /i not "%EXT%"==".html" if /i not "%EXT%"==".htm" goto err_bad_ext

where node >nul 2>nul
if errorlevel 1 goto err_no_node

set "BASE_URL="
for /f "usebackq delims=" %%u in (`powershell -NoProfile -Command "$j=ConvertFrom-Json -InputObject ([IO.File]::ReadAllText('sites.config.json',[Text.Encoding]::UTF8)); if ($j.baseUrl) { ($j.baseUrl -replace '/+$','') }"`) do set "BASE_URL=%%u"
if not defined BASE_URL goto err_no_base

set "SLUG=%~2"
if defined SLUG goto validate_slug

echo.
echo 订单标识 slug（直接回车 = 自动生成 8 位随机字符）
echo 只能用英文小写、数字、短横线；不要用真名。
set /p "SLUG=slug: "
if defined SLUG goto validate_slug

for /f "usebackq delims=" %%i in (`powershell -NoProfile -Command "$c='abcdefghijklmnopqrstuvwxyz0123456789'; $s=''; for($i=0;$i -lt 8;$i++){ $s += $c[(Get-Random -Maximum $c.Length)] }; $s"`) do set "SLUG=%%i"
if not defined SLUG goto err_no_slug

:validate_slug
set "SLUG_CHECK=%SLUG%"
set "SLUG_NEW="
for /f "usebackq delims=" %%v in (`powershell -NoProfile -Command "$s=$env:SLUG_CHECK; if ($s -cmatch '^[A-Za-z0-9][A-Za-z0-9-]{0,47}$' -and $s -notmatch '\.\.' -and $s -notmatch '-$') { $s.ToLowerInvariant() } else { 'bad' }"`) do set "SLUG_NEW=%%v"
if /i "%SLUG_NEW%"=="bad" goto err_bad_slug
if not defined SLUG_NEW goto err_bad_slug
set "SLUG=%SLUG_NEW%"

set "FORCE="
if exist "orders\%SLUG%\index.html" (
  echo.
  echo 订单 %SLUG% 已存在。
  choice /c YN /m "覆盖并重新生成"
  if errorlevel 2 goto err_cancelled
  set "FORCE=--force"
)

echo.
echo 文件： "%INPUT%"
echo 订单： %SLUG%
echo.
echo 正在生成订单 ...
node scripts\publish-order.mjs --input "%INPUT%" --slug "%SLUG%" %FORCE%
if errorlevel 1 goto err_publish

echo.
echo 正在汇总站点 ...
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\deploy-sites.ps1 -Zip
if errorlevel 1 goto err_deploy

echo.
echo ============================================
echo   发布成功
echo ============================================
echo.
echo   链接：%BASE_URL%/g/%SLUG%/
echo   二维码：dist\orders\%SLUG%-qr.png
echo   离线包：dist\orders\%SLUG%.zip
echo.
echo   下一步：
echo   1. 把 dist\site.zip 上传到「订单站」EdgeOne 项目
echo   2. 把上面的链接和二维码发给客户
echo.
echo   注意：不要上传 dist\orders\%SLUG%.zip，会覆盖其他订单。
echo.
if not "%RELEASE_NO_OPEN%"=="1" start "" "dist"
goto done

:err_no_input
echo.
echo [失败] 没有输入文件。
goto fail

:err_bad_input
echo.
echo [失败] 找不到文件： "%INPUT%"
goto fail

:err_bad_ext
echo.
echo [失败] 只支持 .html / .htm 成品文件。
goto fail

:err_no_node
echo.
echo [失败] 找不到 node。请先安装 Node.js，或把 Node 加入 PATH。
goto fail

:err_no_base
echo.
echo [失败] sites.config.json 里还没有填 baseUrl。
echo 请先填入订单站域名，例如 https://xxxx.edgeone.app，再重跑。
goto fail

:err_no_slug
echo.
echo [失败] 随机 slug 生成失败，请手动输入。
goto fail

:err_bad_slug
echo.
echo [失败] slug 不合法： "%SLUG%"
echo 只能用 1–48 位英文字母、数字、短横线（会自动转小写），不能包含中文、空格或 ..
goto fail

:err_cancelled
echo.
echo 已取消，没有覆盖订单。
goto fail

:err_publish
echo.
echo [失败] 生成订单失败，请看上面的报错。
goto fail

:err_deploy
echo.
echo [失败] 汇总站点失败，请看上面的报错。
goto fail

:fail
echo.
echo 已生成的 orders/ 不会删除。
echo 请把上面的错误信息截图发给技术同学。
if not "%RELEASE_NO_PAUSE%"=="1" pause
exit /b 1

:done
if not "%RELEASE_NO_PAUSE%"=="1" pause
exit /b 0
