param([Parameter(Mandatory)][string]$File)
$ErrorActionPreference = 'Stop'
$thumb = $env:GEOLOOM_SIGNER_THUMBPRINT
if ($thumb -notmatch '^[A-Fa-f0-9]{40}$') { throw 'Set GEOLOOM_SIGNER_THUMBPRINT to the approved publisher certificate.' }
if ($env:GEOLOOM_TIMESTAMP_URL -notmatch '^https://[^\s]+$') { throw 'Set GEOLOOM_TIMESTAMP_URL to the timestamp service.' }
& signtool.exe sign /sha1 $thumb /fd SHA256 /tr $env:GEOLOOM_TIMESTAMP_URL /td SHA256 $File
if ($LASTEXITCODE) { throw 'Signing failed.' }
& signtool.exe verify /pa /v $File
if ($LASTEXITCODE) { throw 'Signature verification failed.' }
$sig = Get-AuthenticodeSignature -LiteralPath $File
if ($sig.Status -ne 'Valid' -or $sig.SignerCertificate.Thumbprint -ne $thumb -or !$sig.TimeStamperCertificate) {
    throw 'Publisher or timestamp verification failed.'
}
