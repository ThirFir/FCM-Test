param(
  [string]$ServiceAccountPath,
  [int]$Port = 8787
)

$ErrorActionPreference = "Stop"

$appDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$runtimeDir = Join-Path $appDir ".runtime"
$logsDir = Join-Path $runtimeDir "logs"
$profileDir = Join-Path $runtimeDir "browser-profile"
$serverOutLog = Join-Path $logsDir "server.out.log"
$serverErrLog = Join-Path $logsDir "server.err.log"
$launcherErrorLog = Join-Path $logsDir "launcher-error.log"
$hostName = "127.0.0.1"
$url = "http://$hostName`:$Port"

function Ensure-Directory {
  param([string]$Path)

  if (-not (Test-Path -LiteralPath $Path)) {
    New-Item -ItemType Directory -Path $Path | Out-Null
  }
}

function Remove-SafeDirectory {
  param(
    [string]$Path,
    [string]$AllowedRoot
  )

  if (-not (Test-Path -LiteralPath $Path)) {
    return
  }

  $resolvedPath = [System.IO.Path]::GetFullPath($Path)
  $resolvedRoot = [System.IO.Path]::GetFullPath($AllowedRoot)

  if (-not $resolvedPath.StartsWith($resolvedRoot, [System.StringComparison]::OrdinalIgnoreCase)) {
    throw "Refusing to remove a directory outside the app runtime root: $resolvedPath"
  }

  Remove-Item -LiteralPath $resolvedPath -Recurse -Force
}

function Resolve-ServiceAccountPath {
  param([string]$RequestedPath)

  function Normalize-PathCandidate {
    param([string]$Value)

    if (-not $Value) {
      return $null
    }

    $normalized = $Value.Trim()
    if (
      ($normalized.StartsWith('"') -and $normalized.EndsWith('"')) -or
      ($normalized.StartsWith("'") -and $normalized.EndsWith("'"))
    ) {
      $normalized = $normalized.Substring(1, $normalized.Length - 2)
    }

    return $normalized.Trim()
  }

  $candidate = Normalize-PathCandidate $RequestedPath

  if (-not $candidate) {
    $candidate = Normalize-PathCandidate $env:FIREBASE_SERVICE_ACCOUNT_PATH
  }

  if (-not $candidate) {
    $candidate = Normalize-PathCandidate $env:GOOGLE_APPLICATION_CREDENTIALS
  }

  if (-not $candidate) {
    foreach ($fileName in @("service-account.json", "firebase-service-account.json")) {
      $possiblePath = Join-Path $appDir $fileName
      if (Test-Path -LiteralPath $possiblePath) {
        $candidate = $possiblePath
        break
      }
    }
  }

  if (-not $candidate) {
    $autoDetected = Get-ChildItem -LiteralPath $appDir -Filter "*-firebase-adminsdk-*.json" -File -ErrorAction SilentlyContinue |
      Select-Object -First 1
    if ($autoDetected) {
      $candidate = $autoDetected.FullName
    }
  }

  if (-not $candidate) {
    $inputPath = Read-Host "Optional service account JSON path (press Enter to continue without it)"
    if ($inputPath) {
      $candidate = Normalize-PathCandidate $inputPath
    }
  }

  if (-not $candidate) {
    return $null
  }

  $resolved = Resolve-Path -LiteralPath $candidate -ErrorAction Stop
  return $resolved.ProviderPath
}

function Resolve-NodePath {
  foreach ($commandName in @("node.exe", "node")) {
    $command = Get-Command $commandName -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($command) {
      return $command.Source
    }
  }

  throw "Node.js was not found. Install Node.js or add it to PATH first."
}

function Resolve-Browser {
  $candidates = @(
    @{
      Name = "Microsoft Edge"
      Paths = @(
        "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
        "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe",
        "$env:LocalAppData\Microsoft\Edge\Application\msedge.exe"
      )
      Commands = @("msedge.exe", "msedge")
    },
    @{
      Name = "Google Chrome"
      Paths = @(
        "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
        "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
        "$env:LocalAppData\Google\Chrome\Application\chrome.exe"
      )
      Commands = @("chrome.exe", "chrome")
    },
    @{
      Name = "Brave"
      Paths = @(
        "$env:ProgramFiles\BraveSoftware\Brave-Browser\Application\brave.exe",
        "${env:ProgramFiles(x86)}\BraveSoftware\Brave-Browser\Application\brave.exe",
        "$env:LocalAppData\BraveSoftware\Brave-Browser\Application\brave.exe"
      )
      Commands = @("brave.exe", "brave")
    }
  )

  foreach ($candidate in $candidates) {
    foreach ($path in $candidate.Paths) {
      if ($path -and (Test-Path -LiteralPath $path)) {
        return @{
          Name = $candidate.Name
          Path = $path
        }
      }
    }

    foreach ($commandName in $candidate.Commands) {
      $command = Get-Command $commandName -ErrorAction SilentlyContinue | Select-Object -First 1
      if ($command) {
        return @{
          Name = $candidate.Name
          Path = $command.Source
        }
      }
    }
  }

  throw "No supported Chromium browser was found. Install Edge, Chrome, or Brave."
}

function New-Process {
  param(
    [string]$FilePath,
    [string[]]$Arguments,
    [string]$WorkingDirectory,
    [hashtable]$Environment = @{},
    [bool]$RedirectOutput = $false
  )

  $startInfo = New-Object System.Diagnostics.ProcessStartInfo
  $startInfo.FileName = $FilePath
  $startInfo.WorkingDirectory = $WorkingDirectory
  $startInfo.UseShellExecute = $false
  $startInfo.CreateNoWindow = $true

  $escapedArguments = foreach ($argument in $Arguments) {
    if ($null -eq $argument) {
      continue
    }

    if ($argument -match '[\s"]') {
      '"' + ($argument -replace '"', '\"') + '"'
    } else {
      $argument
    }
  }
  $startInfo.Arguments = [string]::Join(" ", $escapedArguments)

  foreach ($key in $Environment.Keys) {
    $startInfo.EnvironmentVariables[$key] = $Environment[$key]
  }

  if ($RedirectOutput) {
    $startInfo.RedirectStandardOutput = $true
    $startInfo.RedirectStandardError = $true
  }

  $process = New-Object System.Diagnostics.Process
  $process.StartInfo = $startInfo
  $process.EnableRaisingEvents = $true
  return $process
}

Ensure-Directory $runtimeDir
Ensure-Directory $logsDir

if (Test-Path -LiteralPath $launcherErrorLog) {
  Remove-Item -LiteralPath $launcherErrorLog -Force
}

$serverProcess = $null
$browserProcess = $null
$stdoutWriter = $null
$stderrWriter = $null

try {
  Remove-SafeDirectory -Path $profileDir -AllowedRoot $runtimeDir
  Ensure-Directory $profileDir

  if (Test-Path -LiteralPath $serverOutLog) {
    Remove-Item -LiteralPath $serverOutLog -Force
  }

  if (Test-Path -LiteralPath $serverErrLog) {
    Remove-Item -LiteralPath $serverErrLog -Force
  }

  $resolvedServiceAccountPath = Resolve-ServiceAccountPath -RequestedPath $ServiceAccountPath
  $nodePath = Resolve-NodePath
  $browser = Resolve-Browser
  $serverEnv = @{
    HOST = $hostName
    PORT = [string]$Port
  }

  if ($resolvedServiceAccountPath) {
    $serverEnv["FIREBASE_SERVICE_ACCOUNT_PATH"] = $resolvedServiceAccountPath
  }

  $serverProcess = New-Process `
    -FilePath $nodePath `
    -Arguments @("server.js") `
    -WorkingDirectory $appDir `
    -Environment $serverEnv `
    -RedirectOutput $true

  $stdoutWriter = [System.IO.StreamWriter]::new($serverOutLog, $false)
  $stderrWriter = [System.IO.StreamWriter]::new($serverErrLog, $false)

  $serverProcess.add_OutputDataReceived({
    param($sender, $eventArgs)
    if ($eventArgs.Data) {
      $stdoutWriter.WriteLine($eventArgs.Data)
      $stdoutWriter.Flush()
    }
  })

  $serverProcess.add_ErrorDataReceived({
    param($sender, $eventArgs)
    if ($eventArgs.Data) {
      $stderrWriter.WriteLine($eventArgs.Data)
      $stderrWriter.Flush()
    }
  })

  if (-not $serverProcess.Start()) {
    throw "The local Node server could not be started."
  }

  $serverProcess.BeginOutputReadLine()
  $serverProcess.BeginErrorReadLine()

  Write-Host "Starting local server at $url"
  if ($resolvedServiceAccountPath) {
    Write-Host "Using service account: $resolvedServiceAccountPath"
  } else {
    Write-Host "No explicit service account path was supplied. The app may fall back to ADC."
  }

  $deadline = (Get-Date).AddSeconds(20)
  $serverReady = $false

  while ((Get-Date) -lt $deadline) {
    if ($serverProcess.HasExited) {
      throw "The server exited early. Check .runtime\\logs\\server.err.log for details."
    }

    try {
      $null = Invoke-RestMethod -Uri "$url/api/health" -Method Get -TimeoutSec 2
      $serverReady = $true
      break
    } catch {
      Start-Sleep -Milliseconds 500
    }
  }

  if (-not $serverReady) {
    throw "The server did not become ready in time."
  }

  $browserProcess = New-Process `
    -FilePath $browser.Path `
    -Arguments @(
      "--new-window",
      "--app=$url",
      "--user-data-dir=$profileDir",
      "--window-size=1480,1100",
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-sync"
    ) `
    -WorkingDirectory $appDir

  if (-not $browserProcess.Start()) {
    throw "The browser window could not be opened."
  }

  Write-Host "Opened $($browser.Name) in app mode."
  Write-Host "Close that browser window to stop the local server."

  $browserProcess.WaitForExit()
  exit 0
} catch {
  $message = $_.Exception.Message
  $details = $_ | Out-String
  Write-Host ""
  Write-Host "Launcher error: $message" -ForegroundColor Red
  Write-Host "Detailed log: $launcherErrorLog"
  Set-Content -LiteralPath $launcherErrorLog -Value $details
  exit 1
} finally {
  if ($browserProcess -and -not $browserProcess.HasExited) {
    $browserProcess.Kill()
    $browserProcess.WaitForExit()
  }

  if ($serverProcess -and -not $serverProcess.HasExited) {
    Write-Host "Stopping local server..."
    $serverProcess.Kill()
    $serverProcess.WaitForExit()
  }

  if ($stdoutWriter) {
    $stdoutWriter.Dispose()
  }

  if ($stderrWriter) {
    $stderrWriter.Dispose()
  }

  try {
    Remove-SafeDirectory -Path $profileDir -AllowedRoot $runtimeDir
  } catch {
    Write-Host "Browser profile cleanup was skipped: $($_.Exception.Message)"
  }
}
