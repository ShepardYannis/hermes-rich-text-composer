#Requires -Version 5.1
[CmdletBinding()]
param([Parameter(Mandatory)][string]$OutputDirectory)

$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$output = Get-Item -LiteralPath $OutputDirectory -Force
if ($output -isnot [IO.DirectoryInfo] -or $output.Attributes.HasFlag([IO.FileAttributes]::ReparsePoint)) {
    throw 'Choose an existing output directory that is not a redirected path.'
}
Add-Type -AssemblyName System.IO.Compression

$files = @(
    'LICENSE',
    'THIRD_PARTY_NOTICES.md',
    'desktop/plugin.js',
    'desktop/plugin.yaml',
    'licenses/editor-dependencies.txt'
)
$manifest = Get-Content -LiteralPath (Join-Path $repo 'plugin.yaml') -Raw
$version = [regex]::Match($manifest, '(?m)^version: "(?<version>\d+\.\d+\.\d+)"\r?$').Groups['version'].Value
if (-not $version) { throw 'Missing release version in plugin.yaml.' }
$archiveName = "hermes-rich-text-composer-$version.zip"
$zip = Join-Path $output.FullName $archiveName
$checksum = "$zip.sha256"
$stage = Join-Path $output.FullName ('.hrtc-archive-' + [Guid]::NewGuid().ToString('N'))
$temporaryChecksum = "$stage.sha256"

try {
    $stream = [IO.File]::Open($stage, 'CreateNew', 'ReadWrite', 'None')
    try {
        $archive = [IO.Compression.ZipArchive]::new($stream, [IO.Compression.ZipArchiveMode]::Create, $true)
        try {
            foreach ($relative in $files) {
                $file = Get-Item -LiteralPath (Join-Path $repo $relative) -Force
                if ($file -isnot [IO.FileInfo] -or $file.Attributes.HasFlag([IO.FileAttributes]::ReparsePoint) -or
                    $file.Directory.Attributes.HasFlag([IO.FileAttributes]::ReparsePoint)) {
                    throw "Unexpected public archive input: $relative"
                }
                $destination = $relative -replace '^desktop/', ''
                $entry = $archive.CreateEntry("hermes-rich-text-composer/$destination", [IO.Compression.CompressionLevel]::Optimal)
                $entry.LastWriteTime = [DateTimeOffset]::new(2000, 1, 1, 0, 0, 0, [TimeSpan]::Zero)
                $target = $entry.Open()
                try {
                    $inputFile = [IO.File]::OpenRead($file.FullName)
                    try { $inputFile.CopyTo($target) } finally { $inputFile.Dispose() }
                } finally {
                    $target.Dispose()
                }
            }
        } finally {
            $archive.Dispose()
        }
    } finally {
        $stream.Dispose()
    }

    $hash = (Get-FileHash -LiteralPath $stage -Algorithm SHA256).Hash.ToLowerInvariant()
    $checksumText = "$hash  $archiveName`n"
    if ((Test-Path -LiteralPath $zip) -or (Test-Path -LiteralPath $checksum)) {
        if (-not (Test-Path -LiteralPath $zip -PathType Leaf) -or -not (Test-Path -LiteralPath $checksum -PathType Leaf) -or
            (Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash -ne $hash -or
            [IO.File]::ReadAllText($checksum) -cne $checksumText) {
            throw 'This output directory contains a different ZIP or checksum. Choose a fresh output directory.'
        }
    } else {
        [IO.File]::WriteAllText($temporaryChecksum, $checksumText, [Text.UTF8Encoding]::new($false))
        [IO.File]::Move($stage, $zip)
        try { [IO.File]::Move($temporaryChecksum, $checksum) }
        catch { [IO.File]::Delete($zip); throw }
    }
    [pscustomobject]@{ zip = $zip; checksumFile = $checksum; sha256 = $hash }
} finally {
    [IO.File]::Delete($stage)
    [IO.File]::Delete($temporaryChecksum)
}