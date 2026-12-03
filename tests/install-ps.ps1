param([Parameter(Mandatory=$true)][string]$Archive)

$ErrorActionPreference = "Stop"
$Archive = (Resolve-Path -LiteralPath $Archive).Path
$Installer = Join-Path $PSScriptRoot "..\install.ps1"
$Asset = Split-Path -Leaf $Archive
$Root = Join-Path ([System.IO.Path]::GetTempPath()) ("showme test " + [Guid]::NewGuid().ToString("N"))
$UserPath = [Environment]::GetEnvironmentVariable("Path", "User")
$ProcessPath = $env:Path
$OriginalUserProfile = $env:USERPROFILE
$env:USERPROFILE = Join-Path $Root "home"
$env:SHOWME_INSTALL_DIR = Join-Path $Root "install path"
$Executable = Join-Path $env:SHOWME_INSTALL_DIR "showme.exe"
$env:SHOWME_VERSION = "latest"
$env:SHOWME_TEST_CHECKSUM = (Get-FileHash -LiteralPath $Archive).Hash

function Invoke-WebRequest {
  param($Uri, $OutFile, [switch]$UseBasicParsing)
  if ($env:SHOWME_VERSION -eq "latest") {
    if ($Uri -notlike "*/releases/latest/download/*") { throw "Expected latest release URL" }
  } elseif ($Uri -notlike "*/releases/download/$env:SHOWME_VERSION/*") {
    throw "Expected pinned release URL"
  }
  switch -Wildcard ($Uri) {
    "*/checksums.txt" { "$env:SHOWME_TEST_CHECKSUM  $Asset`n$('0' * 64)  showme-bun.zip" | Set-Content -LiteralPath $OutFile }
    "*/$Asset" { Copy-Item -LiteralPath $Archive -Destination $OutFile }
    default { throw "Unexpected download $Uri" }
  }
}

try {
  New-Item -ItemType Directory -Force -Path $Root | Out-Null
  Push-Location $Root
  & $Installer
  $Version = & $Executable --version
  if ($LASTEXITCODE -ne 0 -or $Version -notmatch '^\d+\.\d+\.\d+(?:-rc\.\d+)?$') { throw "Installed executable failed" }

  foreach ($Directory in @(".showme", ".agents/skills/show-me")) {
    New-Item -ItemType Directory -Force -Path $Directory | Out-Null
    Set-Content -LiteralPath "$Directory/keep.txt" -Value "keep"
  }
  Set-Content -LiteralPath (Join-Path $env:SHOWME_INSTALL_DIR "showme.cmd") -Value 'exit /b 99'
  Set-Content -LiteralPath (Join-Path $env:SHOWME_INSTALL_DIR "showme") -Value 'exit 99'
  $ClaudeSkill = Join-Path $env:USERPROFILE ".claude/skills/show-me"
  New-Item -ItemType Directory -Force -Path $ClaudeSkill | Out-Null
  Set-Content -LiteralPath (Join-Path $ClaudeSkill "SKILL.md") -Value "old Claude skill"
  foreach ($Tag in @("v0.3.0-rc.1", "v0.2.0")) {
    $env:SHOWME_VERSION = $Tag
    & $Installer
    foreach ($Launcher in @("showme", "showme.cmd")) {
      if (Test-Path -LiteralPath (Join-Path $env:SHOWME_INSTALL_DIR $Launcher)) { throw "Stale launcher $Launcher" }
    }
  }
  if ((Get-Content -Raw -LiteralPath (Join-Path $ClaudeSkill "SKILL.md")) -notmatch "showme verify") { throw "Claude skill was not refreshed" }
  foreach ($File in @(".showme/keep.txt", ".agents/skills/show-me/keep.txt")) {
    if ((Get-Content -LiteralPath $File) -ne "keep") { throw "Lost $File during upgrade" }
  }
  $Before = (Get-FileHash -LiteralPath $Executable).Hash
  $env:SHOWME_TEST_CHECKSUM = '0' * 64
  try {
    & $Installer
    throw "Expected checksum failure"
  } catch {
    if ($_ -notmatch "Checksum mismatch") { throw }
  }
  if ((Get-FileHash -LiteralPath $Executable).Hash -ne $Before) { throw "Checksum failure changed the installed executable" }
} finally {
  $env:USERPROFILE = $OriginalUserProfile
  Pop-Location
  $env:Path = $ProcessPath
  Remove-Item Env:SHOWME_TEST_CHECKSUM -ErrorAction SilentlyContinue
  [Environment]::SetEnvironmentVariable("Path", $UserPath, "User")
  Remove-Item -LiteralPath $Root -Recurse -Force
}
