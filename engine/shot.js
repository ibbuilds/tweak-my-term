'use strict';
// Screenshot of the terminal, so the agent can compare the real result with the anchor
// and the preview. Windows: the top-most terminal window (or one whose title matches), never other apps.
// macOS: screencapture. Linux: grim, gnome-screenshot, spectacle or ImageMagick import.

const fs = require('fs');
const path = require('path');
const paths = require('./paths');
const sys = require('./sys');

const PS = (out, title, delay, pid = 0) => `
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Drawing
Add-Type @"
using System; using System.Runtime.InteropServices;
public class TmtWin {
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h, IntPtr dc, uint f);
  public struct RECT { public int L, T, R, B; }
  delegate bool EnumProc(IntPtr h, IntPtr p);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc f, IntPtr p);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, System.Text.StringBuilder s, int n);
  // EnumWindows walks top-level windows top-most first, so the first match is the front terminal window.
  public static IntPtr Top(int[] pids, string title) {
    IntPtr found = IntPtr.Zero;
    EnumWindows(delegate (IntPtr h, IntPtr p) {
      uint pid; GetWindowThreadProcessId(h, out pid);
      if (!IsWindowVisible(h) || Array.IndexOf(pids, (int)pid) < 0) return true;
      var s = new System.Text.StringBuilder(512); GetWindowText(h, s, 512);
      if (s.Length == 0 || (title.Length > 0 && s.ToString().IndexOf(title, StringComparison.OrdinalIgnoreCase) < 0)) return true;
      found = h; return false;
    }, IntPtr.Zero);
    return found;
  }
}
"@
[void][TmtWin]::SetProcessDPIAware()
# Only terminal windows: never capture whatever other app is in front (it may be private).
$terms = 'WindowsTerminal','alacritty','wezterm-gui','kitty','ghostty','Hyper','Tabby','rio','contour','OpenConsole'
$title = ${JSON.stringify(title || '')}
[int[]]$pids = @(Get-Process -ErrorAction SilentlyContinue | Where-Object { $terms -contains $_.ProcessName${pid ? ` -and $_.Id -eq ${pid}` : ''} } | ForEach-Object { $_.Id })
$h = [TmtWin]::Top($pids, $title)
if ($h -eq [IntPtr]::Zero) { throw "no terminal window open$(if ($title) { " with '$title' in its title" }): open the terminal (e.g. wt) and run tmt shot again" }
if ([TmtWin]::IsIconic($h)) { [void][TmtWin]::ShowWindow($h, 9) }
Start-Sleep -Milliseconds ${Math.round(delay * 1000)}
$r = New-Object TmtWin+RECT
[void][TmtWin]::GetWindowRect($h, [ref]$r)
$w = $r.R - $r.L; $hh = $r.B - $r.T
if ($w -le 0 -or $hh -le 0) { throw 'window has no size' }
$bmp = New-Object System.Drawing.Bitmap $w, $hh
$g = [System.Drawing.Graphics]::FromImage($bmp)
# PrintWindow renders the window itself (2 = full content, works for GPU-drawn terminals), even if covered.
$dc = $g.GetHdc(); $ok = [TmtWin]::PrintWindow($h, $dc, 2); $g.ReleaseHdc($dc)
if (-not $ok) { throw 'could not render the terminal window' }
$bmp.Save(${JSON.stringify(out)}, [System.Drawing.Imaging.ImageFormat]::Png)
"$w x $hh"
`;

function shot({ dir, title = '', delay = 0.5, pid = 0, exec = sys.exec } = {}) {
  if (pid && !/^\d+$/.test(String(pid))) throw new Error(`--pid takes a process id number, not "${pid}"`);
  fs.mkdirSync(dir, { recursive: true });
  const out = path.join(dir, `shot-${new Date().toISOString().replace(/[-:.]/g, '').slice(0, 15)}.png`);
  const osName = paths.platform();
  let r;
  if (osName === 'windows') {
    r = exec('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', PS(out, title, delay, Number(pid) || 0)], { timeout: 30000 });
  } else if (osName === 'macos') {
    r = exec('screencapture', ['-x', '-T', String(Math.max(0, Math.round(delay))), out], { timeout: 30000 });
  } else {
    const tries = [['grim', [out]], ['gnome-screenshot', ['-f', out]], ['spectacle', ['-b', '-n', '-o', out]], ['import', ['-window', 'root', out]]];
    const found = tries.find(([c]) => sys.which(c));
    if (!found) throw new Error('no screenshot tool found: install grim (Wayland) or ImageMagick (X11)');
    r = exec(found[0], found[1], { timeout: 30000 });
  }
  if (r.status !== 0 || !fs.existsSync(out)) throw new Error(`screenshot failed: ${(r.stderr || r.stdout).trim().slice(0, 400)}`);
  return out;
}

module.exports = { shot };
