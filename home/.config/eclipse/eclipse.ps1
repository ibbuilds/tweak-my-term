# ECLIPSE for Windows PowerShell 5.1 — same design system as the bash prompt
# (~/.config/bash/prompt.bash): same layout, colour roles, shell integration.
#
#   ╭─ ~\projects\folio   main ↑1 ↓2 +2 !3 ?1 · 4.1s · ✘ 1              node 24.15
#   ╰─❯
#
# Dot-sourced from $PROFILE. Cost per prompt: no process outside a repo, one
# `git status` inside one. Runtime versions share bash's cache (~/.cache/eclipse/rt-*).

if ($Host.Name -ne 'ConsoleHost') { return }

# New tabs open on the dossier, drawn first so the tab fills while the rest loads.
# Small panes and ECLIPSE_QUIET=1 stay quiet.
if ($env:WT_SESSION -and -not $env:ECLIPSE_QUIET) {
  $ws = $Host.UI.RawUI.WindowSize
  if ($ws.Width -ge 100 -and $ws.Height -ge 26) { fastfetch -c "$HOME\.config\eclipse\dossier.jsonc"; '' }
}

$script:E = [char]27
$script:EC = @{
  Red    = "$E[38;2;224;32;30m";  RedB  = "$E[1;38;2;224;32;30m"
  Bone   = "$E[38;2;216;210;207m"; BoneB = "$E[1;38;2;216;210;207m"
  Hi     = "$E[1;38;2;242;238;234m"
  Muted  = "$E[38;2;110;98;100m";  Subtle = "$E[38;2;154;142;143m"
  Brass  = "$E[38;2;194;146;74m";  BrassB = "$E[1;38;2;194;146;74m"
  R      = "$E[0m"
}
$script:EcBranch = [string][char]0xE0A0
$script:EcCache  = Join-Path $HOME '.cache\eclipse'
[Console]::OutputEncoding = [Text.Encoding]::UTF8

# ── line editing: PSReadLine 2.4 (history predictions, palette colours) ─────────
Import-Module PSReadLine -MinimumVersion 2.4 -ErrorAction SilentlyContinue
$psrl = Get-Module PSReadLine
# Windows PowerShell ships PSReadLine 2.0, which has no predictions. Newer:
#   Install-Module PSReadLine -Scope CurrentUser -Force
$EcPredict = $psrl -and $psrl.Version -ge [version]'2.2'
if ($EcPredict -and -not [Console]::IsOutputRedirected) {   # predictions need a real console
  Set-PSReadLineOption -PredictionSource History -PredictionViewStyle InlineView
}
Set-PSReadLineOption -EditMode Windows -BellStyle None -HistoryNoDuplicates `
  -HistorySearchCursorMovesToEnd -MaximumHistoryCount 20000 -ContinuationPrompt "$($EC.Muted)∙$($EC.R) "
$EcColors = @{
  Command = "$E[38;2;242;238;234m"; Parameter = "$E[38;2;154;142;143m"; Operator = "$E[38;2;110;98;100m"
  Variable = "$E[38;2;194;146;74m"; String = "$E[38;2;127;145;114m"; Number = "$E[38;2;194;146;74m"
  Type = "$E[38;2;133;151;173m"; Member = "$E[38;2;216;210;207m"; Keyword = "$E[38;2;224;32;30m"
  Comment = "$E[38;2;110;98;100m"; Default = "$E[38;2;216;210;207m"; Error = "$E[4;38;2;224;32;30m"
  Emphasis = "$E[1;38;2;224;32;30m"; Selection = "$E[48;2;77;18;22m"
}
if ($EcPredict) {
  $EcColors += @{ InlinePrediction = "$E[38;2;90;78;80m"; ListPrediction = "$E[38;2;154;142;143m"
                  ListPredictionSelected = "$E[48;2;77;18;22m" }
}
Set-PSReadLineOption -Colors $EcColors
Remove-Variable EcColors
Set-PSReadLineKeyHandler -Key UpArrow   -Function HistorySearchBackward   # prefix search, like bash
Set-PSReadLineKeyHandler -Key DownArrow -Function HistorySearchForward
Set-PSReadLineKeyHandler -Key Tab       -Function MenuComplete
if ($EcPredict) { Set-PSReadLineKeyHandler -Key F2 -Function SwitchPredictionView }   # inline ⇄ list
Set-PSReadLineKeyHandler -Chord 'Ctrl+RightArrow' -Function ForwardWord   # accept prediction word by word
# Transient prompt (as in bash): on Enter the two-line prompt collapses to `❯ cmd`,
# so scrollback reads as commands and output. Incomplete input just continues.
Set-PSReadLineOption -ExtraPromptLineCount 1
Set-PSReadLineKeyHandler -Key Enter -ScriptBlock {
  $line = $null; $cur = $null; $errs = $null
  [Microsoft.PowerShell.PSConsoleReadLine]::GetBufferState([ref]$line, [ref]$cur)
  $null = [System.Management.Automation.Language.Parser]::ParseInput($line, [ref]$null, [ref]$errs)
  if (-not ($errs | Where-Object IncompleteInput)) {
    $global:EcTransient = $true
    [Microsoft.PowerShell.PSConsoleReadLine]::InvokePrompt()
  }
  [Microsoft.PowerShell.PSConsoleReadLine]::AcceptLine()
}
# never record obvious secrets
Set-PSReadLineOption -AddToHistoryHandler {
  param($line) -not ($line -match '(?i)(--token|TOKEN=|PASSWORD=|SECRET=|API_KEY=)' -or $line.StartsWith(' '))
}

# Host stream colours follow the scheme (Red/Yellow/DarkGray = arterial/brass/muted).
$Host.PrivateData.ErrorForegroundColor   = 'Red';      $Host.PrivateData.ErrorBackgroundColor   = $Host.UI.RawUI.BackgroundColor
$Host.PrivateData.WarningForegroundColor = 'Yellow';   $Host.PrivateData.WarningBackgroundColor = $Host.UI.RawUI.BackgroundColor
$Host.PrivateData.VerboseForegroundColor = 'DarkGray'; $Host.PrivateData.VerboseBackgroundColor = $Host.UI.RawUI.BackgroundColor
$Host.PrivateData.DebugForegroundColor   = 'DarkGray'; $Host.PrivateData.DebugBackgroundColor   = $Host.UI.RawUI.BackgroundColor

# ── tools (same as bash) ────────────────────────────────────────────────────────
# zoxide loads on the first idle moment after the prompt (~100 ms off startup; `z`
# is ready before you can type it). Its init is cached and rebuilt when the binary
# changes. Our prompt calls __zoxide_hook itself, so zoxide must not wrap it.
$global:__zoxide_hooked = 1
$null = Register-EngineEvent -SourceIdentifier PowerShell.OnIdle -MaxTriggerCount 1 -Action {
  $zx = Get-Command zoxide -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
  if (-not $zx) { return }
  $dir = Join-Path $HOME '.cache\eclipse'; $zf = Join-Path $dir 'zoxide.ps1'
  if (-not (Test-Path $zf) -or (Get-Item $zx.Source).LastWriteTime -gt (Get-Item $zf).LastWriteTime) {
    New-Item -ItemType Directory -Force $dir | Out-Null
    (& $zx.Source init powershell | Out-String) | Set-Content -Encoding UTF8 $zf
  }
  . $zf                                   # defines global: functions and the z / zi aliases
}
function l   { eza --group-directories-first --icons=auto --hyperlink=auto -a @args }
function ll  { eza --group-directories-first --icons=auto --hyperlink=auto -la --git --time-style=relative --no-user --header @args }
function lt  { eza --group-directories-first --icons=auto --hyperlink=auto --tree --level=2 -a --git-ignore --ignore-glob='.git|node_modules' @args }
function lg  { lazygit @args }
function gs  { git status -sb @args }
function dossier { fastfetch -c (Join-Path $HOME '.config\eclipse\dossier.jsonc') @args; '' }

# ── prompt ──────────────────────────────────────────────────────────────────────
function script:Get-EcGitDir {
  $d = (Get-Location).ProviderPath
  while ($d) {
    $g = Join-Path $d '.git'
    if (Test-Path -LiteralPath $g) { return @{ Root = $d; Git = $g } }
    $p = Split-Path $d -Parent; if ($p -eq $d) { break }; $d = $p
  }
}

function script:Get-EcRuntime([string]$name, [string]$exe, [string]$arg) {
  $f = Join-Path $EcCache "rt-$name"
  $cmd = Get-Command $exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
  if (-not $cmd) { return $null }
  if (-not (Test-Path $f) -or (Get-Item $cmd.Source).LastWriteTime -gt (Get-Item $f).LastWriteTime) {
    New-Item -ItemType Directory -Force $EcCache | Out-Null
    $v = (& $cmd.Source $arg 2>$null | Select-Object -First 1)
    if (-not $v) { return $null }
    [IO.File]::WriteAllText($f, "$v`n")
  }
  $line = [IO.File]::ReadAllLines($f) | Select-Object -First 1
  if ($line -match '(\d+)\.(\d+)') { "$name $($Matches[1]).$($Matches[2])" }
}

function script:Get-EcContext([string]$root) {
  $out = @()
  $has = { param($n) (Test-Path -LiteralPath (Join-Path $root $n)) }
  if (& $has 'package.json') {
    if ((& $has 'bun.lock') -or (& $has 'bun.lockb')) { $out += Get-EcRuntime bun bun --version }
    elseif ((& $has 'deno.json') -or (& $has 'deno.jsonc')) { $out += Get-EcRuntime deno deno --version }
    else { $out += Get-EcRuntime node node --version }
  }
  if ((& $has 'pyproject.toml') -or (& $has 'requirements.txt')) { $out += (Get-EcRuntime python py --version) -replace '^python', 'py' }
  if (& $has 'Cargo.toml') { $out += Get-EcRuntime rust rustc --version }
  if ((& $has 'pom.xml') -or (& $has 'build.gradle') -or (& $has 'build.gradle.kts')) {
    if ($env:JAVA_HOME -match 'jdk-?(\d+)') { $out += "java $($Matches[1])" }
  }
  ($out | Where-Object { $_ }) -join ' · '
}

$script:EcFirst = $true
function global:prompt {
  if ($global:EcTransient) { $global:EcTransient = $false; return "$E]133;A`a$($EC.Red)❯$($EC.R) $E]133;B`a" }
  $ok = $?; $code = $global:LASTEXITCODE
  $h = Get-History -Count 1
  $fresh = $h -and $h.Id -ne $script:EcLastId; $script:EcLastId = if ($h) { $h.Id } else { 0 }
  $failed = $fresh -and (-not $ok)
  $status = if ($failed) { if ($code) { $code } else { 1 } } else { 0 }

  $loc  = (Get-Location).ProviderPath
  $home_ = $HOME.TrimEnd('\')
  $disp = if ($loc -eq $home_) { '~' } elseif ($loc.StartsWith("$home_\", 'OrdinalIgnoreCase')) { '~' + $loc.Substring($home_.Length) } else { $loc }
  $left = ''; $len = 3

  $git = Get-EcGitDir
  if ($git) {
    $root = $git.Root
    $rdisp = if ($root -eq $home_) { '~' } elseif ($root.StartsWith("$home_\", 'OrdinalIgnoreCase')) { '~' + $root.Substring($home_.Length) } else { $root }
    $base = Split-Path $rdisp -Parent; $name = Split-Path $rdisp -Leaf; $sub = $disp.Substring([Math]::Min($rdisp.Length, $disp.Length))
    if ($base -and ($base.Split('\').Count -gt 3)) { $base = '…\' + (Split-Path $base -Leaf) }
    $bp = if ($base) { "$base\" } else { '' }
    $left += "$($EC.Muted)$bp$($EC.Hi)$name$($EC.Bone)$sub"; $len += $bp.Length + $name.Length + $sub.Length

    $head = ''; $oid = ''; $ab = 0; $be = 0; $st = 0; $md = 0; $un = 0; $cf = 0
    $env:GIT_OPTIONAL_LOCKS = '0'
    foreach ($l in (git --no-optional-locks status --porcelain=v2 --branch --ignore-submodules=dirty 2>$null)) {
      if ($l.StartsWith('# branch.head ')) { $head = $l.Substring(14) }
      elseif ($l.StartsWith('# branch.oid ')) { $oid = $l.Substring(13) }
      elseif ($l.StartsWith('# branch.ab ')) { $p = $l.Substring(12).Split(' '); $ab = [int]$p[0].TrimStart('+'); $be = [int]$p[1].TrimStart('-') }
      elseif ($l -match '^[12] ') { if ($l[2] -ne '.') { $st++ }; if ($l[3] -ne '.') { $md++ } }
      elseif ($l.StartsWith('u ')) { $cf++ } elseif ($l.StartsWith('? ')) { $un++ }
    }
    if ($head -eq '(detached)') { $t = "@$($oid.Substring(0, [Math]::Min(7, $oid.Length)))"; $left += " $($EC.Red)$t"; $len += 1 + $t.Length }
    elseif ($head) { $left += " $($EC.RedB)$EcBranch $head"; $len += 3 + $head.Length }
    $f = @()
    if ($ab) { $f += "↑$ab" }; if ($be) { $f += "↓$be" }
    $flags = ($f -join ' ')
    $c = @(); if ($cf) { $c += "=$cf" }; if ($st) { $c += "+$st" }; if ($md) { $c += "!$md" }; if ($un) { $c += "?$un" }
    $flags = (@($flags) + $c | Where-Object { $_ }) -join ' '
    if ($flags) { $left += " $($EC.Brass)$flags"; $len += 1 + $flags.Length }
    $ctxRoot = $root
  } else {
    $left += "$($EC.Bone)$disp"; $len += $disp.Length
    $ctxRoot = $loc
  }

  if ($fresh) {
    $ms = ($h.EndExecutionTime - $h.StartExecutionTime).TotalMilliseconds
    if ($ms -ge 2000) {
      $s = [int][Math]::Floor($ms / 1000)
      $d = if ($s -lt 60) { '{0}.{1}s' -f $s, [int][Math]::Floor(($ms % 1000) / 100) } elseif ($s -lt 3600) { '{0}m{1:00}s' -f [int][Math]::Floor($s / 60), ($s % 60) } else { '{0}h{1:00}m' -f [int][Math]::Floor($s / 3600), [int][Math]::Floor(($s % 3600) / 60) }
      $left += " $($EC.Muted)· $d"; $len += 3 + $d.Length
    }
  }
  if ($status) { $left += " $($EC.Muted)· $($EC.RedB)✘ $status"; $len += 5 + "$status".Length }

  # right side: runtimes + clock, only when it fits
  $cols = $Host.UI.RawUI.WindowSize.Width
  $rt = Get-EcContext $ctxRoot
  $rtext = "$rt"
  $right = ''
  if ($rtext -and $cols -gt 0 -and ($len + $rtext.Length + 6) -le $cols) {
    $right = "$E" + '7' + "$E[$($cols - $rtext.Length - 1)G$($EC.Muted)$rtext$($EC.R)$E" + '8'
  }

  $title = if ($loc -eq $home_) { '~' } else { Split-Path $loc -Leaf }
  $osc = "$E]133;D;$status`a$E]133;A`a$E]9;9;$loc`a$E]0;$title`a"
  $nl = if ($script:EcFirst) { $script:EcFirst = $false; '' } else { "`n" }
  $sym = if ($status) { "$($EC.RedB)❯" } else { "$($EC.BoneB)❯" }
  if ($function:__zoxide_hook) { __zoxide_hook }   # zoxide learns dirs (its own prompt wrapper is replaced by this prompt)
  $global:LASTEXITCODE = $code
  $frame = "$E[38;2;90;78;80m"
  "$osc$nl$frame╭─$($EC.R) $left$($EC.R)$right`n$frame╰─$sym$($EC.R) $E]133;B`a"
}

