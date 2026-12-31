# Turns lines into speech with the voices that come with Windows. Reads JSON from standard input:
# { "voice": "name or empty", "gender": "Female", "lines": [ { "text": "...", "file": "..." } ] }. With no lines it lists the voices.
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -AssemblyName System.Speech
$in = New-Object IO.StreamReader([Console]::OpenStandardInput(), [Text.Encoding]::UTF8)
$job = $in.ReadToEnd() | ConvertFrom-Json
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
if (-not $job.lines) {
  $all = @($s.GetInstalledVoices() | Where-Object { $_.Enabled } | ForEach-Object { @{ id = $_.VoiceInfo.Name; name = $_.VoiceInfo.Name; gender = "$($_.VoiceInfo.Gender)"; language = $_.VoiceInfo.Culture.Name } })
  ConvertTo-Json -Compress -InputObject $all
  exit
}
$known = @($s.GetInstalledVoices() | Where-Object { $_.Enabled } | ForEach-Object { $_.VoiceInfo.Name })
if ($job.voice -and $known -contains $job.voice) { $s.SelectVoice($job.voice) }
else { $s.SelectVoiceByHints([System.Speech.Synthesis.VoiceGender]$job.gender, [System.Speech.Synthesis.VoiceAge]::Adult, 0, [Globalization.CultureInfo]'en-US') }
foreach ($l in $job.lines) {
  $s.SetOutputToWaveFile("$($l.file).part")
  $s.Speak($l.text)
  $s.SetOutputToNull()
  Move-Item -LiteralPath "$($l.file).part" -Destination $l.file -Force
}
'done'
