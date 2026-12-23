$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$manifest = Get-Content (Join-Path $root 'manifest.json') -Raw | ConvertFrom-Json
$version = $manifest.version

$distDir = Join-Path $root 'dist'
if (-not (Test-Path $distDir)) {
  New-Item -ItemType Directory -Path $distDir | Out-Null
}

$zipName = "ekinerja-bukti-dukung-v$version.zip"
$zipPath = Join-Path $distDir $zipName
if (Test-Path $zipPath) {
  Remove-Item $zipPath -Force
}

$relativeFiles = @(
  'manifest.json',
  'background.js',
  'content.js',
  'logger.js',
  'popup.html',
  'popup.js',
  'README.md',
  'apps-script/Code.gs',
  'apps-script/CARA_PASANG.md'
)

$archive = [System.IO.Compression.ZipFile]::Open($zipPath, [System.IO.Compression.ZipArchiveMode]::Create)
try {
  foreach ($rel in $relativeFiles) {
    $fullPath = Join-Path $root ($rel -replace '/', '\')
    if (Test-Path $fullPath) {
      [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
        $archive,
        $fullPath,
        $rel,
        [System.IO.Compression.CompressionLevel]::Optimal
      ) | Out-Null
    }
  }
} finally {
  $archive.Dispose()
}

Write-Output "Bundle berhasil dibuat: $zipPath"
