# A stand-in music app (WPF, so its buttons describe themselves the way Store apps' do) with a small Play button in its bar and a big one on the page.
$src = @'
using System; using System.Windows; using System.Windows.Controls;
static class P { [STAThread] static void Main(string[] a) { var c = new StackPanel(); var f = new Window { Width = 700, Height = 500, Title = "Music", Content = c };
 Action<string,int,string> add = (n, s, say) => { var b = new Button { Content = n, Width = s, Height = s }; b.Click += (o, e) => { System.IO.File.AppendAllText(a[0], say + "\n"); }; c.Children.Add(b); };
 add(a[1], 90, "big"); add("Play", 32, "small"); add("Playlists", 120, "wrong"); new Application().Run(f); } }
'@
Add-Type -TypeDefinition $src -ReferencedAssemblies PresentationFramework, PresentationCore, WindowsBase, System.Xaml -OutputAssembly "$env:TEMP\DeckFakeMusic.exe" -OutputType WindowsApplication
foreach ($name in 'Play Chill mix', 'Pause') {
  $log = "$env:TEMP\clicks-$($name.Length).txt"; Remove-Item $log -ErrorAction SilentlyContinue
  $p = Start-Process "$env:TEMP\DeckFakeMusic.exe" -ArgumentList "`"$log`"", "`"$name`"" -PassThru
  $env:DECK_PROCESS = 'DeckFakeMusic'
  $out = powershell -NoProfile -ExecutionPolicy Bypass -File src/lib/play.ps1
  Start-Sleep 1
  "PLAY [$name] -> $out, clicked: $(if (Test-Path $log) { (Get-Content $log) -join ',' } else { 'nothing' })"
  Stop-Process -Id $p.Id
}
