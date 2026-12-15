# Makes a "Riff Arranger" shortcut on the desktop that opens the app in its own browser window.
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$html = Join-Path $here 'index.html'
$url  = ([System.Uri]$html).AbsoluteUri
$cands = @(
  "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
  "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
  "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe",
  "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
  "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe"
)
$exe  = $cands | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
$desk = [Environment]::GetFolderPath('Desktop')
$ws   = New-Object -ComObject WScript.Shell
$lnk  = $ws.CreateShortcut((Join-Path $desk 'Riff Arranger.lnk'))
if ($exe) {
  $lnk.TargetPath   = $exe
  $lnk.Arguments    = "--app=`"$url`""
  $lnk.IconLocation = "$exe,0"
} else {
  $lnk.TargetPath = $html
}
$lnk.WorkingDirectory = $here
$lnk.Description = 'Riff Arranger'
$lnk.Save()
if ($exe) { Write-Host "Done. 'Riff Arranger' is on your desktop and opens in its own window ($([IO.Path]::GetFileNameWithoutExtension($exe)))." }
else { Write-Host "Done. 'Riff Arranger' is on your desktop and opens in your default browser." }
