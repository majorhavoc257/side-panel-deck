# Prints one JSON line whenever the song Windows reports as playing changes.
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
$md5 = [System.Security.Cryptography.MD5]::Create()
$script:artId = ''
$last = ''; $song = ''; $tries = 0
while (Get-Process -Id $ParentId -ErrorAction SilentlyContinue) {
  $line = 'null'
  try {
    $s = $manager.GetCurrentSession()
    if ($s) {
      $p = Await ($s.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
      $playing = $s.GetPlaybackInfo().PlaybackStatus.ToString() -eq 'Playing'
      $info = @{ title = [string]$p.Title; artist = [string]$p.Artist; app = [string]$s.SourceAppUserModelId; playing = $playing }
      $plain = $info | ConvertTo-Json -Compress
      # The cover can arrive after the title, or replace a stand-in, so keep looking for a while.
      $name = "$($p.Title)|$($p.Artist)"
      if ($name -ne $song) { $song = $name; $tries = 12; $info.art = $null; $last = ''; $artId = ''; $artError = '' }
      if ($tries -gt 0) {
        $tries--
        try { $art = Get-Art $p; if ($art) { $info.art = $art; $last = '' } } catch { $artError = $_.Exception.Message }
        if ($tries -eq 0 -and -not $script:artId -and $artError) { [Console]::Error.WriteLine("album art from $($s.SourceAppUserModelId): $artError") }
      }
      if ($plain -ne $last) { [Console]::Out.WriteLine(($info | ConvertTo-Json -Compress)); [Console]::Out.Flush(); $last = $plain }
      Start-Sleep -Milliseconds 1000
      continue
    }
  } catch { $line = 'null' }
  $song = ''
  if ($line -ne $last) { [Console]::Out.WriteLine($line); [Console]::Out.Flush(); $last = $line }
  Start-Sleep -Milliseconds 1000
}
