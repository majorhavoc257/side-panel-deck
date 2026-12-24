# Presses the big Play button of the playlist or album that a music app is showing.
# DECK_PROCESS is the app's process name. Prints "played", "playing" or "none".
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$A = [System.Windows.Automation.AutomationElement]
$isButton = New-Object System.Windows.Automation.PropertyCondition($A::ControlTypeProperty, [System.Windows.Automation.ControlType]::Button)
$tree = [System.Windows.Automation.TreeScope]
$until = (Get-Date).AddSeconds(18)
Start-Sleep -Milliseconds 1500 # the page that was asked for needs a moment to replace the old one
while ((Get-Date) -lt $until) {
  try {
    $ids = @(Get-Process -Name $env:DECK_PROCESS -ErrorAction SilentlyContinue | ForEach-Object { $_.Id })
    $best = $null; $size = 0
    foreach ($w in $A::RootElement.FindAll($tree::Children, [System.Windows.Automation.Condition]::TrueCondition)) {
      # A Store app's window can belong to a frame process, so its content is looked up by the app's own process id.
      if ($ids -notcontains $w.Current.ProcessId) { continue }
      foreach ($b in $w.FindAll($tree::Descendants, $isButton)) {
        $c = $b.Current
        if ($c.IsOffscreen -or -not $c.IsEnabled -or $c.Name -notmatch '^(Play|Pause)(\s|$)') { continue }
        $r = $c.BoundingRectangle; $s = [math]::Min($r.Width, $r.Height)
        if ($r.IsEmpty -or $s -le $size) { continue }
        $best = $b; $size = $s
      }
    }
    if ($best -and $size -ge 24) {
      if ($best.Current.Name -match '^Pause') { 'playing'; exit }
      $best.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
      'played'; exit
    }
  } catch { } # the window was still changing
  Start-Sleep -Milliseconds 700
}
'none'
