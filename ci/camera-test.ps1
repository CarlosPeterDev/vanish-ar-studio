# Installs VanishAR, then reads "VanishAR Camera" with a separate program (ffmpeg), before and after a vanish.
$ErrorActionPreference = 'Continue'
function Fail($m) { Write-Output "::error::$m"; Get-Content out.txt, err.txt -ErrorAction SilentlyContinue; exit 1 }
if (-not (Get-Command ffmpeg -ErrorAction SilentlyContinue)) { choco install ffmpeg -y --no-progress | Out-Null }

$setup = Get-ChildItem release\VanishAR-Setup-*.exe | Select-Object -First 1
Start-Process $setup.FullName -ArgumentList '/S' -Wait
$dir = "$env:ProgramFiles\VanishAR"
if (-not (Test-Path "$dir\VanishAR.exe")) { Fail 'installed app not found' }
$devices = (ffmpeg -hide_banner -list_devices true -f dshow -i dummy 2>&1 | Out-String)
if ($devices -notmatch 'VanishAR Camera') { Fail "VanishAR Camera is not listed. Devices: $devices" }
Write-Output '::notice::VanishAR Camera is listed by DirectShow after install'

$app = Start-Process "$dir\VanishAR.exe" -ArgumentList '--camera-test','--enable-unsafe-swiftshader','--use-angle=swiftshader','--use-gl=angle' -PassThru -RedirectStandardOutput out.txt -RedirectStandardError err.txt
function WaitFor($pattern) {
  foreach ($i in 1..120) { if (Select-String -Path out.txt -Pattern $pattern -Quiet -ErrorAction SilentlyContinue) { return }; Start-Sleep 1 }
  Fail "the app never reported $pattern"
}
function Grab($file) {
  $p = Start-Process ffmpeg -ArgumentList '-hide_banner','-loglevel','error','-y','-f','dshow','-i','"video=VanishAR Camera"','-frames:v','20','-update','1',$file -PassThru -RedirectStandardError ffmpeg.txt
  if (-not $p.WaitForExit(20000)) { $p.Kill() }
  if (-not (Test-Path $file)) { Get-Content ffmpeg.txt; Fail "no picture arrived from the camera for $file" }
}
WaitFor '^CAMERA '
if (-not (Select-String -Path out.txt -Pattern '^CAMERA true' -Quiet)) { Fail 'the app could not open the camera' }
WaitFor '^READY'
Start-Sleep 2
Grab 'camera-1-live.png'
WaitFor '^GONE'
Grab 'camera-2-vanished.png'
$app | Stop-Process -Force -ErrorAction SilentlyContinue

# The demo person wears red in the middle of the picture; after vanishing, the room must be there instead.
Add-Type -AssemblyName System.Drawing
function Red($file) {
  $b = [System.Drawing.Bitmap]::new((Resolve-Path $file).Path)
  $c = $b.GetPixel([int]($b.Width / 2), [int]($b.Height * 0.8)); $b.Dispose()
  Write-Output ($c.R -gt 180 -and $c.G -lt 100 -and $c.B -lt 100)
}
if (-not (Red 'camera-1-live.png')) { Fail 'the live picture did not show the person' }
if (Red 'camera-2-vanished.png') { Fail 'the person is still in the camera picture after vanishing' }
Write-Output '::notice::Another program received the live picture and then the vanished room from VanishAR Camera'

Start-Sleep 3
Start-Process "$dir\Uninstall VanishAR.exe" -ArgumentList '/S' -Wait
Start-Sleep 10
$devices = (ffmpeg -hide_banner -list_devices true -f dshow -i dummy 2>&1 | Out-String)
if ($devices -match 'VanishAR Camera') { Fail 'the camera is still listed after uninstall' }
Write-Output '::notice::Uninstall removed VanishAR Camera'
exit 0
