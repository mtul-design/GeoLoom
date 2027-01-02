#requires -Version 7.4
[CmdletBinding()]
param(
    [Parameter(Mandatory)][ValidatePattern('^[0-9]{1,5}\.[0-9]{1,5}\.[0-9]{1,5}$')][string]$Version,
    [ValidateSet('Stable','Beta','Development')][string]$Channel = 'Stable',
    [string]$SigningKey,
    [ValidatePattern('^[1-9][0-9]{0,14}$')][string]$BuildNumber = [DateTime]::UtcNow.ToString('yyyyMMddHHmmss'),
    [string]$DotnetPath = 'dotnet',
    [string]$MakensisPath,
    [string]$BootstrapperPath,
    [switch]$Installer,
    [switch]$TestCopy
)

$ErrorActionPreference = 'Stop'
if ($Installer -and $Channel -ne 'Stable') { throw 'NSIS is reserved for Stable installations.' }
if ($TestCopy -and $Channel -ne 'Development') { throw 'TestCopy requires Development.' }
if (!$SigningKey -and !$TestCopy) { throw 'A signing key outside the repository is required.' }
$root = (Resolve-Path "$PSScriptRoot/..").Path
$repo = (git -C $root rev-parse HEAD).Trim()
if ($LASTEXITCODE -ne 0 -or $repo -notmatch '^[0-9a-f]{40}$') { throw 'Missing source revision.' }
if (!$TestCopy -and (git -C $root status --porcelain)) { throw 'Release requires a clean working tree.' }
$channel = (Get-Culture).TextInfo.ToTitleCase($Channel.ToLowerInvariant())
$tag = "v$Version"
if ($Channel -ne 'Stable') { $tag += '-' + $Channel.ToLowerInvariant() + ".$BuildNumber" }
$out = Join-Path $root "artifacts/releases/$tag-$BuildNumber"
if (Test-Path -LiteralPath $out) { throw 'Output exists. Use a new build number.' }
$base = Join-Path $out "GeoLoom-$Channel"
$publish = Join-Path $out 'publish'
$dotnet = (Get-Command $DotnetPath).Source
$stamp = [DateTime]::UtcNow.ToString("yyyy-MM-ddTHH:mm:ssZ")
$rsa = [Security.Cryptography.RSA]::Create(3072)
try {
    if ($SigningKey) {
        $path = (Resolve-Path -LiteralPath $SigningKey).Path
        if ($path.StartsWith($root + [IO.Path]::DirectorySeparatorChar,[StringComparison]::OrdinalIgnoreCase)) { throw 'Store the signing key outside the repository.' }
        $rsa.ImportFromPem([IO.File]::ReadAllText($path))
        if ($rsa.KeySize -lt 3072) { throw 'Use an RSA key of at least 3072 bits.' }
    }
    $public = [Convert]::ToBase64String($rsa.ExportSubjectPublicKeyInfo())
    node --test "$root/tests/updates.test.cjs"
    if ($LASTEXITCODE) { throw 'UI tests failed.' }
    & $dotnet run --project "$root/tests/updater"
    if ($LASTEXITCODE) { throw 'Updater tests failed.' }
    New-Item -ItemType Directory -Path $out | Out-Null
    if ($Installer) {
        & "$PSScriptRoot/build-installer.ps1" -Version $Version -DotnetPath $dotnet -MakensisPath $MakensisPath -BootstrapperPath $BootstrapperPath -SourceRevision $repo -BuildNumber $BuildNumber -BuildDate $stamp -UpdatePublicKey $public
        Copy-Item -LiteralPath "$root/artifacts/publish" -Destination $publish -Recurse
        foreach ($ext in 'exe','sha256') { Copy-Item -LiteralPath "$root/artifacts/GeoLoom-Setup-$Version.$ext" -Destination $out }
    } else {
        & $dotnet publish "$PSScriptRoot/GeoLoom.csproj" -c Release -r win-x64 --self-contained true "-p:Version=$Version" "-p:SourceRevisionId=$repo" "-p:UpdateChannel=$Channel" "-p:BuildNumber=$BuildNumber" "-p:BuildDate=$stamp" "-p:UpdatePublicKey=$public" -p:DebugType=None -p:DebugSymbols=false -o $publish
        if ($LASTEXITCODE) { throw 'Publish failed.' }
        if ($Channel -eq 'Stable') { & "$PSScriptRoot/sign.ps1" "$publish/GeoLoom.exe" }
    }
    if ((Get-Item "$publish/GeoLoom.exe").VersionInfo.ProductVersion -notlike "$Version+$repo*") { throw 'Build metadata mismatch.' }
    $notes = (git -C $root log -10 --format='%s' $repo) -join [Environment]::NewLine
    if ($LASTEXITCODE) { throw 'Cannot get release notes.' }
    $notes = $notes.Substring(0,[Math]::Min(8000,$notes.Length))
    [IO.File]::WriteAllText("$out/CHANGELOG.md",$notes)
    [IO.Compression.ZipFile]::CreateFromDirectory($publish,"$base.zip")
    python "$root/tools/test_release_contents.py" $publish "$base.zip"
    if ($LASTEXITCODE) { throw "Package verification failed" }
    $hash = (Get-FileHash -LiteralPath "$base.zip" -Algorithm SHA256).Hash
    [IO.File]::WriteAllText("$base.sha256","$hash  GeoLoom-$Channel.zip")
    $manifest = [ordered]@{
        Version=$Version; Build=[long]$BuildNumber; Channel=$Channel; Size=(Get-Item "$base.zip").Length
        Sha256=$hash; Notes=$notes; Schema=1; Revision=$repo; BuildDate=$stamp
    } | ConvertTo-Json -Compress
    $raw = [Text.Encoding]::UTF8.GetBytes($manifest)
    $signature = $rsa.SignData($raw,[Security.Cryptography.HashAlgorithmName]::SHA256,[Security.Cryptography.RSASignaturePadding]::Pss)
    [IO.File]::WriteAllBytes("$base.json",$raw)
    [IO.File]::WriteAllBytes("$base.sig",$signature)
    if ($TestCopy) {
        & $dotnet run --project "$root/tests/updater" --no-build -- --test-copy $base $public
        if ($LASTEXITCODE) { throw 'Test-copy activation failed.' }
    }
    Write-Host "Local files only ($tag) $out"
} finally { $rsa.Dispose() }
