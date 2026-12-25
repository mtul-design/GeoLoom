[CmdletBinding()]
param(
    [string]$Version = '1.0.4',
    [string]$DotnetPath = '',
    [string]$MakensisPath = '',
    [string]$BootstrapperPath = '',
    [string]$SourceRevision = '',
    [string]$Configuration = 'Release'
)

$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

if ($Version -notmatch '^\d+\.\d+\.\d+(?:\.\d+)?$') {
    throw "Версия должна быть в формате x.y.z или x.y.z.w: $Version"
}
$versionQuad = if ($Version.Split('.').Count -eq 4) { $Version } else { "$Version.0" }

$scriptDir = $PSScriptRoot
$repoRoot = (Resolve-Path (Join-Path $scriptDir '..\..')).Path
$artifactsDir = Join-Path $repoRoot 'MVP\artifacts'
$toolsDir = Join-Path $artifactsDir 'tools'
$publishDir = Join-Path $artifactsDir 'publish'
New-Item -ItemType Directory -Force -Path $artifactsDir, $toolsDir | Out-Null

function Resolve-CommandPath {
    param([string]$Given, [string]$Name)
    if ($Given) {
        if (Test-Path -LiteralPath $Given) { return (Resolve-Path -LiteralPath $Given).Path }
        $cmd = Get-Command $Given -ErrorAction SilentlyContinue
        if ($cmd) { return $cmd.Source }
        throw "Не найден $Name`: $Given"
    }
    $cmd = Get-Command $Name -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }
    return $null
}

$dotnet = Resolve-CommandPath $DotnetPath 'dotnet'
if (-not $dotnet) { throw 'Не найден .NET SDK 10. Установите его: https://dotnet.microsoft.com/download/dotnet/10.0' }
$sdks = & $dotnet --list-sdks 2>&1
if ($LASTEXITCODE -ne 0 -or -not ($sdks -match '(?m)^10\.')) {
    throw 'Для сборки нужен .NET 10 SDK (найден другой SDK): https://dotnet.microsoft.com/download/dotnet/10.0'
}

$makensis = Resolve-CommandPath $MakensisPath 'makensis.exe'
if (-not $makensis) {
    $nsisRoot = Join-Path $toolsDir 'nsis-3.11'
    $makensis = Join-Path $nsisRoot 'makensis.exe'
    if (-not (Test-Path -LiteralPath $makensis)) {
        $nsisZip = Join-Path $toolsDir 'nsis-3.11.zip'
        if (-not (Test-Path -LiteralPath $nsisZip)) {
            Write-Host 'Скачивание NSIS 3.11...'
            Invoke-WebRequest -Uri 'https://downloads.sourceforge.net/project/nsis/NSIS%203/3.11/nsis-3.11.zip' -OutFile $nsisZip -UseBasicParsing
        }
        Expand-Archive -LiteralPath $nsisZip -DestinationPath $toolsDir -Force
    }
    if (-not (Test-Path -LiteralPath $makensis)) { throw 'Не найден makensis.exe после распаковки NSIS' }
}

$nsisBootstrapper = Join-Path $toolsDir 'MicrosoftEdgeWebview2Setup.exe'
$sourceBootstrapper = $BootstrapperPath
if ($sourceBootstrapper) {
    if (-not (Test-Path -LiteralPath $sourceBootstrapper)) { throw "Не найден WebView2 bootstrapper: $sourceBootstrapper" }
    $sourceBootstrapper = (Resolve-Path -LiteralPath $sourceBootstrapper).Path
} elseif (Test-Path -LiteralPath $nsisBootstrapper) {
    $sourceBootstrapper = $nsisBootstrapper
} else {
    Write-Host 'Скачивание Microsoft Edge WebView2 Evergreen Bootstrapper...'
    Invoke-WebRequest -Uri 'https://go.microsoft.com/fwlink/p/?LinkId=2124703' -OutFile $nsisBootstrapper -UseBasicParsing
    $sourceBootstrapper = $nsisBootstrapper
}
if ($sourceBootstrapper -ne $nsisBootstrapper) { Copy-Item -LiteralPath $sourceBootstrapper -Destination $nsisBootstrapper -Force }
$sig = Get-AuthenticodeSignature -LiteralPath $nsisBootstrapper
if ($sig.Status -ne 'Valid' -or -not $sig.SignerCertificate -or $sig.SignerCertificate.Subject -notmatch 'Microsoft Corporation') {
    throw "Проверка подписи WebView2 bootstrapper не пройдена: $($sig.Status) $($sig.SignerCertificate.Subject)"
}

$sourceRevision = $SourceRevision.Trim()
if (-not $sourceRevision) {
    $git = Resolve-CommandPath '' 'git'
    if ($git) {
        $sourceRevision = (& $git -C $repoRoot rev-parse HEAD 2>$null | Select-Object -First 1).Trim()
        $dirty = (& $git -C $repoRoot status --porcelain 2>$null | Select-Object -First 1)
        if ($dirty) { Write-Warning 'Рабочее дерево изменено: сборка не соответствует чистому коммиту.' }
    }
}
if ($sourceRevision -notmatch '^[0-9a-fA-F]{40}$') {
    throw 'Не удалось определить полный SHA коммита. Передайте -SourceRevision <40 hex символов>.'
}
$sourceRevision = $sourceRevision.ToLowerInvariant()

if (Test-Path -LiteralPath $publishDir) { Remove-Item -LiteralPath $publishDir -Recurse -Force }
Write-Host "Публикация self-contained win-x64 (.NET 10), ревизия $sourceRevision..."
& $dotnet publish (Join-Path $scriptDir 'GeoLoom.csproj') -c $Configuration -r win-x64 --self-contained true `
    "-p:Version=$Version" "-p:SourceRevisionId=$sourceRevision" "-p:DebugType=None" "-p:DebugSymbols=false" -o $publishDir
if ($LASTEXITCODE -ne 0) { throw "dotnet publish завершился с кодом $LASTEXITCODE" }
$publishedVersion = (Get-Item -LiteralPath (Join-Path $publishDir 'GeoLoom.exe')).VersionInfo.ProductVersion
if ($publishedVersion -notlike "*+$sourceRevision*") {
    throw "Версия опубликованного GeoLoom.exe не содержит SHA ревизии: $publishedVersion"
}

Copy-Item -LiteralPath (Join-Path $repoRoot 'MVP\LICENSES.md') -Destination (Join-Path $publishDir 'LICENSES.md') -Force
$wv2Package = Join-Path $env:USERPROFILE '.nuget\packages\microsoft.web.webview2'
if (-not (Test-Path -LiteralPath $wv2Package)) { throw "Не найден пакет WebView2: $wv2Package" }
$assetsPath = Join-Path $scriptDir 'obj/project.assets.json'
if (-not (Test-Path -LiteralPath $assetsPath)) { throw "Не найден project.assets.json: $assetsPath" }
$assets = Get-Content -Raw -LiteralPath $assetsPath | ConvertFrom-Json
$resolved = $assets.libraries.PSObject.Properties.Name | Where-Object { $_ -like 'Microsoft.Web.WebView2/*' } | Select-Object -First 1
if (-not $resolved) { throw 'В project.assets.json нет пакета Microsoft.Web.WebView2.' }
$wv2Version = Get-Item -LiteralPath (Join-Path $wv2Package ($resolved.Split('/')[1]))
foreach ($item in @(
    @{ Source = 'LICENSE.txt'; Target = 'WebView2-LICENSE.txt' },
    @{ Source = 'NOTICE.txt'; Target = 'WebView2-NOTICE.txt' }
)) {
    $licenseSource = Join-Path $wv2Version.FullName $item.Source
    if (-not (Test-Path -LiteralPath $licenseSource)) { throw "Не найден файл лицензии WebView2: $licenseSource" }
    Copy-Item -LiteralPath $licenseSource -Destination (Join-Path $publishDir $item.Target) -Force
}

$outFile = Join-Path $artifactsDir "GeoLoom-Setup-$Version.exe"
if (Test-Path -LiteralPath $outFile) { Remove-Item -LiteralPath $outFile -Force }
$manifest = @(
    foreach ($file in Get-ChildItem -LiteralPath $publishDir -Recurse -File) {
        'Delete "$INSTDIR' + $file.FullName.Substring($publishDir.Length).Replace('$','$$') + '"'
    }
    foreach ($dir in Get-ChildItem -LiteralPath $publishDir -Recurse -Directory | Sort-Object FullName -Descending) {
        'RMDir "$INSTDIR' + $dir.FullName.Substring($publishDir.Length).Replace('$','$$') + '"'
    }
)
$manifest | Set-Content -Encoding UTF8 (Join-Path $artifactsDir 'uninstall-files.nsh')
Write-Host 'Сборка установщика NSIS...'
& $makensis /V2 "/DAPP_VERSION=$Version" "/DVERSION_QUAD=$versionQuad" (Join-Path $scriptDir 'installer\GeoLoom.nsi')
if ($LASTEXITCODE -ne 0) { throw "makensis завершился с кодом $LASTEXITCODE" }
if (-not (Test-Path -LiteralPath $outFile)) { throw "Установщик не создан: $outFile" }

$hash = (Get-FileHash -LiteralPath $outFile -Algorithm SHA256).Hash.ToLowerInvariant()
$sumFile = Join-Path $artifactsDir "GeoLoom-Setup-$Version.sha256"
"$hash  GeoLoom-Setup-$Version.exe" | Set-Content -LiteralPath $sumFile -Encoding Ascii
Write-Host "Готово: $outFile"
Write-Host "SHA256: $hash"
