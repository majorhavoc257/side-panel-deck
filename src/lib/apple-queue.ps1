# Reads the "Playing Next" list out of the Apple Music window, because Apple offers no other way. Prints JSON lines, reads "open".
param([int]$ParentId)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, WindowsBase
$parts = [System.Windows.Automation.AutomationElement], [System.Windows.Automation.AutomationPattern], [System.Windows.Rect] | ForEach-Object { $_.Assembly.Location }
Add-Type -TypeDefinition ([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'apple-queue.cs'), [Text.Encoding]::UTF8)) -ReferencedAssemblies $parts
[Deck.AppleQueue]::Run($ParentId)
