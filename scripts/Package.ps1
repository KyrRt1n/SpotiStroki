$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
& node.exe (Join-Path $root 'scripts\build.cjs')
if ($LASTEXITCODE) { throw 'Build failed' }
Add-Type -AssemblyName System.IO.Compression,System.IO.Compression.FileSystem
$source = Join-Path $root 'dist\stroki'
$dest = Join-Path $root 'dist\SpotiStroki.zip'
$stream = [IO.File]::Create($dest)
try {
    $zip = New-Object IO.Compression.ZipArchive($stream, [IO.Compression.ZipArchiveMode]::Create)
    try {
        foreach ($file in 'index.js','manifest.json','style.css') {
            [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, (Join-Path $source $file), "stroki/$file")
        }
    } finally { $zip.Dispose() }
} finally { $stream.Dispose() }
Get-Item $dest | Select-Object FullName,Length
