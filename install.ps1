$ErrorActionPreference = "Stop"

$Repo = if ($env:SHOWME_REPO) { $env:SHOWME_REPO } else { "Fl4nor/show-me" }
$Version = if ($env:SHOWME_VERSION) { $env:SHOWME_VERSION } else { "latest" }
$InstallDir = if ($env:SHOWME_INSTALL_DIR) { $env:SHOWME_INSTALL_DIR } else { Join-Path $HOME ".local\bin" }

if ($PSVersionTable.PSVersion.Major -lt 6) {
  [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 -bor [Net.ServicePointManager]::SecurityProtocol
}

$Arch = $null
try {
  $RuntimeArch = [System.Runtime.InteropServices.RuntimeInformation]::OSArchitecture.ToString().ToUpperInvariant()
  switch ($RuntimeArch) {
    "X64" { $Arch = "x64" }
    "ARM64" { $Arch = "arm64" }
  }
} catch {}

if (-not $Arch) {
  $ProcArch = if ($env:PROCESSOR_ARCHITEW6432) { $env:PROCESSOR_ARCHITEW6432 } else { $env:PROCESSOR_ARCHITECTURE }
  switch ($ProcArch.ToUpperInvariant()) {
    "AMD64" { $Arch = "x64" }
    "ARM64" { $Arch = "arm64" }
    default { throw "Unsupported architecture: $ProcArch" }
  }
}

$Asset = "showme-windows-$Arch.zip"
$BaseUrl = if ($Version -eq "latest") {
  "https://github.com/$Repo/releases/latest/download"
} else {
  "https://github.com/$Repo/releases/download/$Version"
}

$TmpDir = Join-Path ([System.IO.Path]::GetTempPath()) ("showme-install-" + [System.Guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Force -Path $TmpDir | Out-Null

try {
  $ChecksumsPath = Join-Path $TmpDir "checksums.txt"
  $ExtractDir = Join-Path $TmpDir "extract"
  $OldProgress = $ProgressPreference
  $ProgressPreference = "SilentlyContinue"

  try {
    Invoke-WebRequest -Uri "$BaseUrl/checksums.txt" -OutFile $ChecksumsPath -UseBasicParsing
    $Expected = $null
    foreach ($Line in Get-Content -LiteralPath $ChecksumsPath) {
      if ($Line -match '^([0-9a-fA-F]{64})\s+(.+)$' -and $Matches[2].Trim() -eq $Asset) {
        $Expected = $Matches[1].ToLowerInvariant()
        break
      }
    }
    if (-not $Expected) {
      throw "Missing checksum for $Asset"
    }
    $ArchivePath = Join-Path $TmpDir $Asset
    Write-Host "Downloading $Asset from $BaseUrl..."
    Invoke-WebRequest -Uri "$BaseUrl/$Asset" -OutFile $ArchivePath -UseBasicParsing
    $Actual = (Get-FileHash -LiteralPath $ArchivePath -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($Expected -ne $Actual) {
      throw "Checksum mismatch for $Asset"
    }
  } finally {
    $ProgressPreference = $OldProgress
  }

  Expand-Archive -LiteralPath $ArchivePath -DestinationPath $ExtractDir -Force
  New-Item -ItemType Directory -Force -Path $InstallDir | Out-Null
  $TargetPath = Join-Path $InstallDir "showme.exe"
  Move-Item -LiteralPath (Join-Path $ExtractDir "showme.exe") -Destination $TargetPath -Force
  $OldLaunchers = @("showme", "showme.cmd")
  foreach ($Launcher in $OldLaunchers) {
    $OldPath = Join-Path $InstallDir $Launcher
    if (Test-Path -LiteralPath $OldPath -PathType Leaf) {
      Remove-Item -LiteralPath $OldPath -Force
    }
  }

  $NormalizedInstallDir = $InstallDir.TrimEnd("\")
  $UserPath = [Environment]::GetEnvironmentVariable("Path", "User")
  $PathEntries = if ($UserPath) { $UserPath -split ";" | Where-Object { $_ } } else { @() }
  $AlreadyInUserPath = $false
  foreach ($Entry in $PathEntries) {
    if ($Entry.TrimEnd("\").Equals($NormalizedInstallDir, [System.StringComparison]::OrdinalIgnoreCase)) {
      $AlreadyInUserPath = $true
      break
    }
  }

  if (-not $AlreadyInUserPath) {
    $NewUserPath = if ($UserPath) { "$UserPath;$InstallDir" } else { $InstallDir }
    [Environment]::SetEnvironmentVariable("Path", $NewUserPath, "User")
    Write-Host "Added $InstallDir to your User PATH."
  }

  $SessionEntries = $env:Path -split ";" | Where-Object { $_ }
  $AlreadyInSessionPath = $false
  foreach ($Entry in $SessionEntries) {
    if ($Entry.TrimEnd("\").Equals($NormalizedInstallDir, [System.StringComparison]::OrdinalIgnoreCase)) {
      $AlreadyInSessionPath = $true
      break
    }
  }
  if (-not $AlreadyInSessionPath) {
    $env:Path = if ($env:Path) { "$env:Path;$InstallDir" } else { $InstallDir }
  }

  Write-Host "Installed showme to $TargetPath"
  Write-Host "Run 'showme install-skill' to install the agent skill."
} finally {
  Remove-Item -Path $TmpDir -Recurse -Force -ErrorAction SilentlyContinue
}
