#Requires -Version 5.1
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$parent = (Get-Item -LiteralPath ([IO.Path]::GetTempPath())).FullName.TrimEnd([IO.Path]::DirectorySeparatorChar)
$work = Join-Path $parent ('HRTC distribution test ' + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $work | Out-Null

try {
    $firstDir = New-Item -ItemType Directory -Path (Join-Path $work 'first archive')
    $secondDir = New-Item -ItemType Directory -Path (Join-Path $work 'second archive')
    $build = Join-Path $repo 'scripts/Build-Zip.ps1'
    $first = & $build -OutputDirectory $firstDir.FullName
    $second = & $build -OutputDirectory $secondDir.FullName
    $repeat = & $build -OutputDirectory $firstDir.FullName
    if ($first.sha256 -ne $second.sha256 -or $first.sha256 -ne $repeat.sha256 -or
        (Get-FileHash -LiteralPath $first.zip -Algorithm SHA256).Hash -ne $first.sha256 -or
        (Get-Content -LiteralPath $first.checksumFile -Raw).Trim() -ne "$($first.sha256)  $([IO.Path]::GetFileName($first.zip))") {
        throw 'Release ZIP or its SHA-256 receipt is not reproducible.'
    }

    $sources = @{
        'LICENSE' = 'LICENSE'
        'THIRD_PARTY_NOTICES.md' = 'THIRD_PARTY_NOTICES.md'
        'plugin.js' = 'desktop/plugin.js'
        'plugin.yaml' = 'desktop/plugin.yaml'
        'licenses/editor-dependencies.txt' = 'licenses/editor-dependencies.txt'
    }
    foreach ($built in @($first, $second)) {
        $expanded = Join-Path ([IO.Path]::GetDirectoryName($built.zip)) 'expanded'
        Expand-Archive -LiteralPath $built.zip -DestinationPath $expanded
        $pluginRoot = Join-Path $expanded 'hermes-rich-text-composer'
        $names = @(Get-ChildItem -LiteralPath $expanded -Recurse -File -Force | ForEach-Object {
            $_.FullName.Substring($expanded.Length + 1).Replace('\', '/')
        })
        $expected = @($sources.Keys | ForEach-Object { "hermes-rich-text-composer/$_" })
        if (@(Compare-Object -ReferenceObject $expected -DifferenceObject $names).Count) {
            throw 'Unexpected files in the public ZIP.'
        }
        foreach ($name in $sources.Keys) {
            $extractedHash = (Get-FileHash -LiteralPath (Join-Path $pluginRoot $name)).Hash
            $sourceHash = (Get-FileHash -LiteralPath (Join-Path $repo $sources[$name])).Hash
            if ($extractedHash -ne $sourceHash) { throw "Extracted bytes differ for $name." }
        }
    }
    Write-Output "Reproducible archive SHA-256: $($first.sha256)"
    Write-Output 'PASS: repeatable public ZIP, SHA-256 receipt, exact archive allowlist, and exact extracted plugin bytes.'
} finally {
    $resolved = (Get-Item -LiteralPath $work -Force).FullName
    if ([IO.Path]::GetDirectoryName($resolved) -eq $parent -and [IO.Path]::GetFileName($resolved).StartsWith('HRTC distribution test ')) {
        Remove-Item -LiteralPath $resolved -Recurse -Force
    }
}