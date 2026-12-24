# Watches this PC for the deck: app volumes, sound outputs, the app in front, and load. Prints JSON lines, reads commands.
# It runs beside the deck in its own process, so trouble in a sound driver cannot take the deck down.
param([int]$ParentId)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false
[Console]::InputEncoding = New-Object System.Text.UTF8Encoding $false
Add-Type -TypeDefinition ([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'pc.cs'), [Text.Encoding]::UTF8))
[Deck.Pc]::Run($ParentId)
