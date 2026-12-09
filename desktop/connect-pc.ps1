param([ValidateSet('Prepare','Install','Run','Status')][string]$Mode = 'Status')
$ErrorActionPreference = 'Stop'
$deviceRoot = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'Moodrobe\PersonalGPT'
$keyFile = Join-Path $deviceRoot 'device.dpapi'
$pathsFile = Join-Path $deviceRoot 'programs.json'
function Read-DeviceKey {
  $sealedValue = Get-Content -Raw -LiteralPath $keyFile
  return [Net.NetworkCredential]::new('', (ConvertTo-SecureString $sealedValue.Trim())).Password
}
if ($Mode -eq 'Prepare') {
  [void][IO.Directory]::CreateDirectory($deviceRoot)
  if (!(Test-Path -LiteralPath $keyFile)) {
    $bytes = New-Object byte[] 32
    $random = [Security.Cryptography.RandomNumberGenerator]::Create()
    try { $random.GetBytes($bytes) } finally { $random.Dispose() }
    $key = [BitConverter]::ToString($bytes).Replace('-','').ToLowerInvariant()
    $sealedValue = ConvertFrom-SecureString (ConvertTo-SecureString $key -AsPlainText -Force)
    $stream = [IO.File]::Open($keyFile, 'CreateNew', 'Write','None')
    try { $buf = [Text.Encoding]::UTF8.GetBytes($sealedValue); $stream.Write($buf,0,$buf.Length) } finally { $stream.Close() }
  }
  $hash = [Security.Cryptography.SHA256]::Create()
  try { [BitConverter]::ToString($hash.ComputeHash([Text.Encoding]::ASCII.GetBytes((Read-DeviceKey)))).Replace('-','').ToLowerInvariant() } finally { $hash.Dispose() }
  exit 0
}
if ($Mode -eq 'Status') {
  $reply=Invoke-RestMethod -Uri 'https://moodrobe-style-studio-hs.hosu895.chatgpt.site/api/pc-device/status' -Headers @{'X-Moodrobe-Device'=(Read-DeviceKey)} -MaximumRedirection 0 -TimeoutSec 20
  [pscustomobject]@{Online=$reply.online; LastSeen=$reply.lastSeen}
  exit 0
}
if ($Mode -eq 'Install') {
  if (!(Test-Path -LiteralPath $keyFile)) { throw 'Prepare the device connection first.' }
  $node = (Get-Command node.exe -CommandType Application -ErrorAction Stop | Select-Object -First 1).Source
  $codex = (Get-Command codex.exe -CommandType Application -ErrorAction Stop | Select-Object -First 1).Source
  $status = (& $codex login status 2>&1 | Out-String)
  if ($status -notmatch 'Logged in using ChatGPT') { throw 'Sign in to the official Codex CLI using ChatGPT first.' }
  Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'pc-worker.mjs') -Destination $deviceRoot -Force
  Copy-Item -LiteralPath $PSCommandPath -Destination (Join-Path $deviceRoot 'connect-pc.ps1') -Force
  @{node=$node;codex=$codex} | ConvertTo-Json | Set-Content -LiteralPath $pathsFile -Encoding UTF8
  $shellPath = (Get-Process -Id $PID).Path
  $launcherArgs = '-NoLogo -NoProfile -NonInteractive -ExecutionPolicy RemoteSigned -WindowStyle Hidden -File "'+(Join-Path $deviceRoot 'connect-pc.ps1')+'" -Mode Run'
  $startup = [Environment]::GetFolderPath('Startup')
  $shortcut = (New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path $startup 'Moodrobe Personal GPT.lnk'))
  $shortcut.TargetPath=$shellPath; $shortcut.Arguments=$launcherArgs; $shortcut.WorkingDirectory=$deviceRoot; $shortcut.WindowStyle=7; $shortcut.Save()
  Start-Process -FilePath $shellPath -ArgumentList $launcherArgs -WorkingDirectory $deviceRoot -WindowStyle Hidden
  'Moodrobe personal background worker installed for this Windows user.'
  exit 0
}
$lock = New-Object Threading.Mutex($false,'Local\MoodrobePersonalGPTWorker')
try {
  try { $acquired = $lock.WaitOne(0) } catch [Threading.AbandonedMutexException] { $acquired=$true }
  if(!$acquired){exit 0}
  $programs=Get-Content -Raw -Encoding UTF8 -LiteralPath $pathsFile | ConvertFrom-Json
  $env:MOODROBE_DEVICE_TOKEN=Read-DeviceKey
  $env:MOODROBE_CODEX_EXE=$programs.codex
  if(!(Test-Path -LiteralPath $programs.codex)){$env:MOODROBE_CODEX_EXE=(Get-Command codex.exe -CommandType Application | Select-Object -First 1).Source}
  $node=$programs.node
  if(!(Test-Path -LiteralPath $node)){$node=(Get-Command node.exe -CommandType Application | Select-Object -First 1).Source}
  & $node (Join-Path $deviceRoot 'pc-worker.mjs')
  exit $LASTEXITCODE
}finally{
  if($acquired){$lock.ReleaseMutex()}
  $lock.Dispose()
}
