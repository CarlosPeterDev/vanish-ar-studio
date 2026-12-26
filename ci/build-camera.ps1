# Builds the "VanishAR Camera" DirectShow filter from softcam (MIT, https://github.com/tshino/softcam),
# pinned to one commit and renamed with its own class id so it never collides with another program's copy.
$ErrorActionPreference = 'Stop'
$root = Resolve-Path "$PSScriptRoot\.."
$src = Join-Path $env:RUNNER_TEMP 'softcam'
git clone -q https://github.com/tshino/softcam.git $src
git -C $src checkout -q 35349254167528884873e41c0b7e6b1939c74d26
if ($LASTEXITCODE) { throw 'could not fetch softcam' }

function Patch($file, $pattern, $new) {
  $path = Join-Path $src $file
  $text = Get-Content $path -Raw
  if ($text -notmatch $pattern) { throw "patch no longer applies: $file $pattern" }
  Set-Content $path ($text -replace $pattern, $new) -NoNewline
}
Patch 'src\softcam\softcam.cpp' 'DEFINE_GUID\(CLSID_DShowSoftcam,[^;]*;' 'DEFINE_GUID(CLSID_DShowSoftcam, 0x8e7b5a31, 0x4c2d, 0x4f0b, 0x9a, 0x6e, 0x2d, 0x7c, 0x1b, 0x5f, 0x9a, 0x47);'
Patch 'src\softcam\softcam.cpp' 'L"DirectShow Softcam"' 'L"VanishAR Camera"'
Patch 'src\softcamcore\FrameBuffer.cpp' 'DirectShow Softcam/NamedMutex' 'VanishAR Camera/NamedMutex'
Patch 'src\softcamcore\FrameBuffer.cpp' 'DirectShow Softcam/SharedMemory' 'VanishAR Camera/SharedMemory'
# Link the C++ runtime in, so the camera loads inside any app without extra downloads.
Set-Content (Join-Path $src 'Directory.Build.targets') '<Project><ItemDefinitionGroup><ClCompile><RuntimeLibrary>MultiThreaded</RuntimeLibrary></ClCompile></ItemDefinitionGroup></Project>'

$msbuild = & "${env:ProgramFiles(x86)}\Microsoft Visual Studio\Installer\vswhere.exe" -latest -requires Microsoft.Component.MSBuild -find 'MSBuild\**\Bin\MSBuild.exe' | Select-Object -First 1
& $msbuild (Join-Path $src 'softcam.sln') /t:softcam /p:Configuration=Release /p:Platform=x64 /p:PlatformToolset=v143 /m /nologo /v:minimal | Tee-Object -Variable log
if ($LASTEXITCODE) { $log | Select-String 'error' | Select-Object -First 10 | ForEach-Object { Write-Output "::error::$_" }; throw 'camera build failed' }

$dll = Get-ChildItem $src -Recurse -Filter softcam.dll | Select-Object -First 1
$out = Join-Path $root 'apps\windows\camera'
New-Item -ItemType Directory -Force $out | Out-Null
Copy-Item $dll.FullName $out
Copy-Item (Join-Path $src 'LICENSE') (Join-Path $out 'softcam-LICENSE.txt')
