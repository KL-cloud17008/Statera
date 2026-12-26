# Validate and align by default. -Sign stages a locally verified update only.
[CmdletBinding()]
param([switch]$Sign)

$ErrorActionPreference = 'Stop'
$sdk = $env:ANDROID_HOME
if (!$sdk) { $sdk = $env:ANDROID_SDK_ROOT }
if (!$sdk -or !$env:JAVA_HOME) { throw 'Set ANDROID_HOME and JAVA_HOME before preparing the APK.' }
$tools = Join-Path $sdk 'build-tools\35.0.0'
$java = Join-Path $env:JAVA_HOME 'bin\java.exe'
$signer = Join-Path $tools 'lib\apksigner.jar'
$public = Join-Path (Split-Path $PSScriptRoot) 'public'
$previous = Join-Path $public 'downloads\athanor-steps.apk'
$build = Join-Path $PSScriptRoot 'app\build\outputs\apk\release'
$unsigned = Join-Path $build 'app-release-unsigned.apk'
$expected = 'dd43d1baf7ad52dc8e356ccf101b3d1ed832afc33811d9c8950af5aea255d002'

function Assert-AthanorSignature([string]$Apk) {
    $report = & $java -jar $signer verify --verbose --print-certs $Apk
    if ($LASTEXITCODE -ne 0) { throw 'APK signature verification failed.' }
    $certs = @($report | Where-Object { $_ -match '^Signer #\d+ certificate SHA-256 digest:' })
    if ($report -notcontains 'Number of signers: 1' -or $certs.Count -ne 1 -or
        $certs[0] -ne "Signer #1 certificate SHA-256 digest: $expected") {
        throw 'Certificate mismatch. Keep the existing app and download.'
    }
}

function Assert-AthanorPackage([string]$Apk, [int]$Code, [string]$Version) {
    $metadata = & "$tools\aapt2.exe" dump badging $Apk
    $prefix = "package: name='app.athanor.steps' versionCode='$Code' versionName='$Version' "
    if ($LASTEXITCODE -ne 0 -or !$metadata[0].StartsWith($prefix) -or $metadata -match '^application-debuggable') {
        throw 'Unexpected package, version or debug build.'
    }
    $permissions = @($metadata | Where-Object { $_ -match "^uses-permission: name='android.permission.health\." })
    if ($permissions.Count -ne 2 -or $permissions -notcontains "uses-permission: name='android.permission.health.READ_STEPS'" -or
        $permissions -notcontains "uses-permission: name='android.permission.health.READ_HEALTH_DATA_IN_BACKGROUND'") {
        throw 'Unexpected Health Connect permissions.'
    }
}

$links = @(Get-Content -Raw -LiteralPath "$public\.well-known\assetlinks.json" | ConvertFrom-Json)
$fingerprints = @($links[0].target.sha256_cert_fingerprints)
if ($links.Count -ne 1 -or $links[0].target.package_name -ne 'app.athanor.steps' -or
    $fingerprints.Count -ne 1 -or ($fingerprints[0] -replace ':','') -ne $expected) {
    throw 'Website association does not match the existing app.'
}
$oldHash = (Get-FileHash -LiteralPath $previous -Algorithm SHA256).Hash
if ((Get-Content -LiteralPath "$previous.sha256" -Raw).Trim() -ne "$oldHash  athanor-steps.apk") {
    throw 'The current APK does not match its checksum.'
}
if ($oldHash -eq '6c7ebdde8222a8cbf3625ce3c260f696540201bdd5d55b247b3116cb91cd9db3') {
    Assert-AthanorPackage $previous 3 '1.1.1'
} elseif ($oldHash -eq '1e614ded204f194d2aa684c8629db11b77e002b0835f54c58591b0ca15f4146f') {
    Assert-AthanorPackage $previous 4 '1.2.0'
} elseif ($oldHash -eq '921113ba15b6fed48f0ac21c99cff133c18aa60ee96a85ec59cda81a0d54f36f') {
    Assert-AthanorPackage $previous 5 '1.3.0'
} else {
    # Support repeat checks once the signed update is staged locally.
    Assert-AthanorPackage $previous 6 '1.3.1'
}
Assert-AthanorSignature $previous
Assert-AthanorPackage $unsigned 6 '1.3.1'
$stage = New-Item -ItemType Directory -Path "$build\candidate-$(New-Guid)"
$aligned = Join-Path $stage.FullName 'athanor-1.3.1-unsigned.apk'
& "$tools\zipalign.exe" -P 16 4 $unsigned $aligned
if ($LASTEXITCODE -ne 0) { throw 'APK alignment failed.' }
& "$tools\zipalign.exe" -c -P 16 4 $aligned
if ($LASTEXITCODE -ne 0) { throw 'APK alignment verification failed.' }
Write-Output "Verified current download and prepared unsigned v1.3.1 at $aligned"
if (!$Sign) { return }

if (!$env:ATHANOR_SIGNING_KEY -or !$env:ATHANOR_SIGNING_PASSWORD -or
    !(Test-Path -LiteralPath $env:ATHANOR_SIGNING_KEY -PathType Leaf)) {
    throw 'Existing keystore and password required in the signing process environment.'
}
$cert = Join-Path $stage.FullName 'release.cer'
& "$env:JAVA_HOME\bin\keytool.exe" -exportcert -alias athanor -keystore $env:ATHANOR_SIGNING_KEY `
    -storepass:env ATHANOR_SIGNING_PASSWORD -file $cert *> $null
if ($LASTEXITCODE -ne 0 -or (Get-FileHash -LiteralPath $cert -Algorithm SHA256).Hash -ne $expected) {
    throw 'Could not confirm the original release certificate. Signing stopped.'
}
$signed = Join-Path $stage.FullName 'athanor-steps.apk'
& $java -jar $signer sign --ks $env:ATHANOR_SIGNING_KEY --ks-key-alias athanor `
    --ks-pass env:ATHANOR_SIGNING_PASSWORD --key-pass env:ATHANOR_SIGNING_PASSWORD `
    --v4-signing-enabled false --out $signed $aligned *> $null
if ($LASTEXITCODE -ne 0) { throw 'Signing failed. The download has not changed.' }
Assert-AthanorSignature $signed
Assert-AthanorPackage $signed 6 '1.3.1'
& "$tools\zipalign.exe" -c -P 16 4 $signed
if ($LASTEXITCODE -ne 0) { throw 'Signed APK alignment verification failed.' }
$hash = (Get-FileHash -LiteralPath $signed -Algorithm SHA256).Hash.ToLowerInvariant()
Set-Content -LiteralPath "$signed.sha256" -Encoding ascii -Value "$hash  athanor-steps.apk"
Write-Output "Verified signed v1.3.1 at $signed. Public files are unchanged."
