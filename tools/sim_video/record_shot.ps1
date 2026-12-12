# Record one shot of ResilientNav-Sim for the portfolio video: start the sim on a scenario
# (unattended, 1920x1080 windowed at the top-left of the primary monitor, setup screen off,
# autopilot on), wait until the scenario has started, then record the window with ffmpeg
# (desktop duplication + NVENC, 60 fps) for -Seconds while sending keys on a schedule, and
# close the sim. The sim and ffmpeg paths are this PC's; change them for another machine.
#
#   powershell -File tools/sim_video/record_shot.ps1 -Name b_thun -Scenario scenarios/lszw_32_circuit.yaml `
#       -WarmupS 20 -Seconds 40 -Keys "10:C"
#
# -Keys is "seconds:KEY" pairs (seconds after the recording starts): C, F2, F3, F4, Tab, Enter,
# Esc, Up, Down, Left, Right, Space, one letter/digit, or CLICK:x:y (a left click at screen pixel x,y). -Settings are more SimSettings, e.g.
# "LidarViewAtStart=1". Raw shots land in tools/.cache/simshots/ (not committed).
param(
    [Parameter(Mandatory = $true)][string]$Name,
    [Parameter(Mandatory = $true)][string]$Scenario,
    [double]$WarmupS = 10,
    [double]$Seconds = 30,
    [string[]]$Keys = @(),
    [string[]]$Settings = @(),
    [switch]$SetupScreen,
    [string[]]$Extra = @(),
    [string]$Sim = "E:/ResilientNav-Sim",
    [string]$Engine = "E:/UE_5.8",
    [string]$Ffmpeg = "D:/ResilientNav-SDK/resilientnav_film/tools/ffmpeg-9.0.2-full_build/bin/ffmpeg.exe"
)
$ErrorActionPreference = "Stop"
$Out = Join-Path (Resolve-Path (Join-Path $PSScriptRoot "..")).Path ".cache/simshots"
New-Item -ItemType Directory -Force $Out | Out-Null
$File = Join-Path $Out "$Name.mp4"

Add-Type -TypeDefinition @"
using System; using System.Runtime.InteropServices;
public class Win {
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int cx, int cy, uint f);
  [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint dx, uint dy, uint d, UIntPtr extra);
}
"@
$VK = @{ C = 0x43; F2 = 0x71; F3 = 0x72; F4 = 0x73; Tab = 0x09; Enter = 0x0D; Esc = 0x1B; Up = 0x26; Down = 0x28;
         Left = 0x25; Right = 0x27; Space = 0x20 }
function Send-Key([string]$k) {
    if ($k -like "CLICK:*") {   # CLICK:x:y, in screen pixels (the window is at 0,0)
        $c = $k -split ":"
        [Win]::SetCursorPos([int]$c[1], [int]$c[2]) | Out-Null
        Start-Sleep -Milliseconds 120
        [Win]::mouse_event(2, 0, 0, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 60; [Win]::mouse_event(4, 0, 0, 0, [UIntPtr]::Zero)
        return
    }
    $code = if ($VK.ContainsKey($k)) { $VK[$k] } else { [int][char]$k.ToUpper() }
    [Win]::keybd_event([byte]$code, 0, 0, [UIntPtr]::Zero)
    Start-Sleep -Milliseconds 60
    [Win]::keybd_event([byte]$code, 0, 2, [UIntPtr]::Zero)
}

Get-Process UnrealEditor -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep -Seconds 2
$Log = Join-Path $Sim "Saved/Logs/ResilientNavSim.log"
Remove-Item $Log -ErrorAction SilentlyContinue
$S = "-ini:Game:[/Script/ResilientNavSim.SimSettings]"
$ArgList = @("`"$Sim/ResilientNavSim.uproject`"", "-game", "-windowed", "-ResX=1920", "-ResY=1080", "-WinX=0", "-WinY=0",
    "-unattended", "$($S):ScenarioFile=$Scenario", "$($S):bMissionSetupAtStart=$($SetupScreen.IsPresent)",
    "$($S):bAutopilotAtStart=True", "$($S):bLockstep=False", "$($S):Scenery=Swisstopo")
foreach ($x in $Settings) { $ArgList += "$($S):$x" }
foreach ($x in $Extra) { $ArgList += $x }
$P = Start-Process -FilePath "$Engine/Engine/Binaries/Win64/UnrealEditor.exe" -ArgumentList $ArgList -PassThru
Write-Host "[$Name] sim pid $($P.Id), waiting for the scenario ..."
$deadline = (Get-Date).AddMinutes(6)
while ($true) {
    if ($P.HasExited) { throw "the sim exited early" }
    if ((Test-Path $Log) -and (Select-String -Path $Log -Pattern "Scenario .* started" -Quiet)) { break }
    if ((Get-Date) -gt $deadline) { throw "the scenario did not start in 6 minutes" }
    Start-Sleep -Seconds 2
}
Start-Sleep -Seconds 3
$P.Refresh()
[Win]::ShowWindow($P.MainWindowHandle, 9) | Out-Null
[Win]::SetWindowPos($P.MainWindowHandle, [IntPtr](-1), 0, 0, 0, 0, 3) | Out-Null   # topmost
[Win]::SetForegroundWindow($P.MainWindowHandle) | Out-Null
Write-Host "[$Name] started; warm-up $WarmupS s"
Start-Sleep -Seconds $WarmupS

$ffArgs = @("-y", "-loglevel", "error", "-init_hw_device", "d3d11va", "-filter_complex",
    "ddagrab=output_idx=0:framerate=60:draw_mouse=0:offset_x=0:offset_y=0:video_size=1920x1080,hwdownload,format=bgra,format=nv12",
    "-t", "$Seconds", "-c:v", "h264_nvenc", "-preset", "p5", "-cq", "19", "-b:v", "0", $File)
$F = Start-Process -FilePath $Ffmpeg -ArgumentList $ffArgs -PassThru -WindowStyle Hidden
$t0 = Get-Date
foreach ($kv in ($Keys | Sort-Object { [double]($_ -split ":")[0] })) {
    $at, $key = $kv -split ":", 2
    $wait = [double]$at - ((Get-Date) - $t0).TotalSeconds
    if ($wait -gt 0) { Start-Sleep -Milliseconds ([int]($wait * 1000)) }
    Send-Key $key
    Write-Host "[$Name] key $key at $at s"
}
$F.WaitForExit()
Get-Process UnrealEditor -ErrorAction SilentlyContinue | Stop-Process -Force
Write-Host "[$Name] done: $File ($([int]((Get-Item $File).Length / 1MB)) MB)"
