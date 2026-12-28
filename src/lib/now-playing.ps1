# Prints one JSON line whenever the song Windows reports as playing changes, or its position jumps.
# Reads commands: "seek 83" (seconds), "shuffle", "repeat", "next".
param([int]$ParentId)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
function Await($op, [Type]$type) {
  $task = $asTask.MakeGenericMethod($type).Invoke($null, @($op))
  if (-not $task.Wait(4000)) { throw 'timeout' }
  $task.Result
}
[void][Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
[void][Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties, Windows.Media.Control, ContentType = WindowsRuntime]
$manager = Await ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
try { Add-Type -AssemblyName PresentationCore, WindowsBase } catch { [Console]::Error.WriteLine("picture converter: $($_.Exception.Message)") }
# Album art is optional: if this part fails, titles still work.
try {
  [void][Windows.Storage.Streams.IRandomAccessStreamWithContentType, Windows.Storage.Streams, ContentType = WindowsRuntime]
  [void][Windows.Storage.Streams.IRandomAccessStreamReference, Windows.Storage.Streams, ContentType = WindowsRuntime]
  [void][Windows.Storage.Streams.IContentTypeProvider, Windows.Storage.Streams, ContentType = WindowsRuntime]
  $openRead = [Windows.Storage.Streams.IRandomAccessStreamReference].GetMethod('OpenReadAsync')
  $getType = [Windows.Storage.Streams.IContentTypeProvider].GetProperty('ContentType')
  $asRead = [System.IO.WindowsRuntimeStreamExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsStreamForRead' -and $_.GetParameters().Count -eq 1 } | Select-Object -First 1
} catch { [Console]::Error.WriteLine("album art setup: $($_.Exception.Message)") }
# PowerShell sees these as bare COM objects, so their methods are called through the interface types.
# It also wraps values in PSObject, which .NET reflection refuses, hence .PSObject.BaseObject.
function Get-Art($p) {
  if (-not $p.Thumbnail) { throw 'the player gave no picture' }
  $open = $openRead.Invoke($p.Thumbnail.PSObject.BaseObject, $null)
  $task = $asTask.MakeGenericMethod([Windows.Storage.Streams.IRandomAccessStreamWithContentType]).Invoke($null, [object[]]@(, $open.PSObject.BaseObject))
  if (-not $task.Wait(4000)) { throw 'the picture took too long' }
  $stream = $task.Result.PSObject.BaseObject
  $net = $asRead.Invoke($null, [object[]]@(, $stream))
  $mem = New-Object System.IO.MemoryStream
  $net.CopyTo($mem); $net.Dispose()
  if ($mem.Length -eq 0) { throw 'the player sent an empty picture' }
  if ($mem.Length -gt 8MB) { throw "the picture is too big ($($mem.Length) bytes)" }
  $bytes = $mem.ToArray()
  $id = "$($bytes.Length)-$([BitConverter]::ToString($md5.ComputeHash($bytes)))"
  if ($id -eq $script:artId) { return $null } # same picture as already sent
  try { $png = ConvertTo-Png $bytes } catch {
    # Say what arrived, so an unknown format can be recognised from the log.
    $head = [BitConverter]::ToString($bytes, 0, [Math]::Min(16, $bytes.Length))
    $why = $_.Exception; while ($why.InnerException) { $why = $why.InnerException }
    # JPEG and PNG work in the deck as they are.
    if ($head -like 'FF-D8-FF*' -or $head -like '89-50-4E-47*') {
      $script:artId = $id
      return "data:$(if ($bytes[0] -eq 0xFF) { 'image/jpeg' } else { 'image/png' });base64,$([Convert]::ToBase64String($bytes))"
    }
    throw "Windows cannot read this picture: $([string]$getType.GetValue($stream)), $($bytes.Length) bytes, starts $head ($($why.Message))"
  }
  $script:artId = $id
  'data:image/png;base64,' + [Convert]::ToBase64String($png)
}
# Players send formats the deck's window cannot open, so Windows' own decoder turns every cover into a PNG.
function ConvertTo-Png([byte[]]$bytes) {
  $in = New-Object System.IO.MemoryStream (, $bytes)
  $frame = [System.Windows.Media.Imaging.BitmapDecoder]::Create($in, 'PreservePixelFormat', 'OnLoad').Frames[0]
  $scale = [Math]::Min(1, 480 / [Math]::Max($frame.PixelWidth, $frame.PixelHeight))
  $small = New-Object System.Windows.Media.Imaging.TransformedBitmap $frame, (New-Object System.Windows.Media.ScaleTransform $scale, $scale)
  $encoder = New-Object System.Windows.Media.Imaging.PngBitmapEncoder
  $encoder.Frames.Add([System.Windows.Media.Imaging.BitmapFrame]::Create($small))
  $out = New-Object System.IO.MemoryStream
  $encoder.Save($out)
  , $out.ToArray()
}
# Where the song is. Players report this now and then; the deck counts on from there by itself.
function Add-Position($info, $s) {
  $t = $s.GetTimelineProperties()
  $length = ($t.EndTime - $t.StartTime).TotalSeconds
  if ($length -le 0) { return }
  $at = $t.LastUpdatedTime.ToUnixTimeMilliseconds()
  $now = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
  if ($at -le 0 -or $at -gt $now) { $at = $now }
  $c = $s.GetPlaybackInfo().Controls
  $info.length = [Math]::Round($length, 1)
  $info.position = [Math]::Round(($t.Position - $t.StartTime).TotalSeconds, 1)
  $info.at = $at
  $info.canSeek = [bool]$c.IsPlaybackPositionEnabled
}
function Add-Modes($info, $s) {
  $b = $s.GetPlaybackInfo()
  if ($b.Controls.IsShuffleEnabled) { $info.shuffle = [bool]$b.IsShuffleActive }
  if ($b.Controls.IsRepeatEnabled) { $info.repeat = [string]$b.AutoRepeatMode }
}
function Invoke-Order([string]$line, $s) {
  $word, $value = $line.Trim() -split ' ', 2
  switch ($word) {
    'seek' { [void](Await ($s.TryChangePlaybackPositionAsync([long]([double]::Parse($value, [Globalization.CultureInfo]::InvariantCulture) * 1e7))) ([bool])) }
    'next' { [void](Await ($s.TrySkipNextAsync()) ([bool])); $script:hurry = [DateTime]::UtcNow.AddSeconds(4) } # someone waits for the next song
    'shuffle' { [void](Await ($s.TryChangeShuffleActiveAsync(-not [bool]$s.GetPlaybackInfo().IsShuffleActive)) ([bool])) }
    'repeat' {
      $next = @{ None = 'List'; List = 'Track'; Track = 'None' }[[string]$s.GetPlaybackInfo().AutoRepeatMode]
      [void](Await ($s.TryChangeAutoRepeatModeAsync([Windows.Media.MediaPlaybackAutoRepeatMode]::$next)) ([bool]))
    }
  }
}
try { [void][Windows.Media.MediaPlaybackAutoRepeatMode, Windows.Media, ContentType = WindowsRuntime] } catch { }
$reader = New-Object System.IO.StreamReader ([Console]::OpenStandardInput())
$heard = $reader.ReadLineAsync()
# Waits up to a second, but wakes at once for a command.
$script:hurry = [DateTime]::MinValue
function Wait-Turn($s) {
  $ms = if ([DateTime]::UtcNow -lt $script:hurry) { 120 } else { 1000 }
  if (-not $script:heard) { Start-Sleep -Milliseconds $ms; return }
  if (-not $script:heard.Wait($ms)) { return }
  $line = $script:heard.Result
  $script:heard = if ($null -eq $line) { $null } else { $reader.ReadLineAsync() }
  if ($line -and $s) { try { Invoke-Order $line $s; Start-Sleep -Milliseconds $(if ($line -eq 'next') { 60 } else { 250 }) } catch { [Console]::Error.WriteLine("$line : $($_.Exception.Message)") } }
}
$trouble = ''
$md5 = [System.Security.Cryptography.MD5]::Create()
$script:artId = ''
$last = ''; $song = ''; $tries = 0; $spot = 0; $long = $null
while (Get-Process -Id $ParentId -ErrorAction SilentlyContinue) {
  $line = 'null'
  try {
    $s = $manager.GetCurrentSession()
    if ($s) {
      $p = Await ($s.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
      $playing = $s.GetPlaybackInfo().PlaybackStatus.ToString() -eq 'Playing'
      $info = @{ title = [string]$p.Title; artist = [string]$p.Artist; app = [string]$s.SourceAppUserModelId; playing = $playing }
      try { Add-Modes $info $s } catch { if (-not $trouble) { $trouble = $_.Exception.Message; [Console]::Error.WriteLine("song modes: $trouble") } }
      $plain = $info | ConvertTo-Json -Compress
      # A new position only counts when it is not simply the old one plus the time that went by.
      try { Add-Position $info $s } catch { if (-not $trouble) { $trouble = $_.Exception.Message; [Console]::Error.WriteLine("song position: $trouble") } }
      $here = if ($info.length) { if ($playing) { $info.at - $info.position * 1000 } else { $info.position * 1000 } } else { 0 }
      if ([Math]::Abs($here - $spot) -gt 1500 -or $info.length -ne $long) { $last = '' }
      # The cover can arrive after the title, or replace a stand-in, so keep looking for a while.
      $name = "$($p.Title)|$($p.Artist)"
      if ($name -ne $song) { $song = $name; $tries = 12; $info.art = $null; $last = ''; $artId = ''; $artError = '' }
      if ($tries -gt 0) {
        $tries--
        try { $art = Get-Art $p; if ($art) { $info.art = $art; $last = '' } } catch { $artError = $_.Exception.Message }
        if ($tries -eq 0 -and -not $script:artId -and $artError) { [Console]::Error.WriteLine("album art from $($s.SourceAppUserModelId): $artError") }
      }
      if ($plain -ne $last) { [Console]::Out.WriteLine(($info | ConvertTo-Json -Compress)); [Console]::Out.Flush(); $last = $plain; $spot = $here; $long = $info.length }
      Wait-Turn $s
      continue
    }
  } catch { $line = 'null' }
  $song = ''
  if ($line -ne $last) { [Console]::Out.WriteLine($line); [Console]::Out.Flush(); $last = $line }
  Wait-Turn $null
}
