# tweak-my-term redesign plan: reproduce, measure, loop

Base: `main` @ 8af2b49 (clean). Planning only: no repo files were changed.
Tags: **[V]** verified this session or by a catalog entry that cites its source; **[U]** unverified. Sources are listed in Appendix A.

## 0. The decision in one paragraph

Stop designing looks from mood words. Every build reproduces a real 5/5 reference's **terminals**: the same number of windows, in the same places, with the same values. Values come from the rice's own dotfiles, pinned to the post date, and from pixels measured in its screenshot. A deterministic compiler (`tmt reproduce`) turns a `refspec.json` into a **scene**: one isolated WezTerm process per window, each with its own config file, placed by pixel rect. The agent only fills the gaps. An **independent judge** (a separate agent plus pixel metrics) scores a masked, terminals-only screenshot against the masked reference, element by element. The agent loops until the score passes. Trials live only in the run folder, so the loop needs no approval round per iteration. Installing the kept look still goes through stage → plan → approve → apply → verify → measure. A 10-reference benchmark with a holdout split tracks progress in `evals/bench/results.jsonl`.

---

## 1. Root causes (evidence)

| # | Cause (as given) | Verdict | Evidence | Fixed by |
|---|---|---|---|---|
| 1 | Gates guard process, not the look | **Confirmed** | `engine/run.js` `plan()` records `designSteps()`. That means: `asked()` needs 3+ `Q: … A:` lines; `references()` needs 3+ links with `take:`; `savedRefs()` needs 3+ images; plus a `Parts:` section, `look.json` and `preview.png`. `undecided()` requires a `{choice, why}` for every element and penalizes repeated whys (`whyCount < 4`). The Stop hook (`engine/hook.js:136-138`) blocks only until verify/measure. Nothing computes resemblance to the reference. | §2: the result gate is a judge score; the paperwork gates are cut |
| 2 | The reference only inspires | **Confirmed** | SKILL stage 3 `anchor.png` → stage 4 palette from the anchor. The trial run's palette came from a wallhaven fern wallpaper. The reference's repo (pzs6wb → angelofallars/dotfiles) was never read, although `tmt parts rice` exists. Study `elements` are prose with estimated hexes. Annotations have boxes but no values. | §3 refspec from repo plus pixels |
| 3 | Real tools are missing on Windows | **Partly wrong** | Most widgets have native Windows tools: cava (winget, installed), btop4win, fastfetch, pipes-rs, rusty-rain, yazi **[V catalog]**. The real gaps: (a) no widget→tool mapping that preserves the look; (b) the agent improvised fakes instead: hand-written `001-cards.js`/`002-bonsai.js`, cava `raw` output piped into node (stepped bars), and **git commits standing in for the music player**; (c) cava is not on PATH (`%LOCALAPPDATA%\cava\cava.exe`); (d) ncmpcpp has no native Windows path. | §5 coverage table, `catalog/widgets.json` |
| 4 | Several terminals are crammed into one window | **Confirmed. Root is the data model.** | playbook.md's "Desktop idea → terminal version" table maps *floating cards with gaps* to *panes with padding in one window*. The study `build:` lines say "panes". `look.schema.json` has one `layout.arrangement` tree. `layoutSame()` counts panes. `engine/shot.js` captures **one** window (PrintWindow). The study batches rate one-window card dashboards at ~60-65% fidelity ("no per-card radius, shadow or gaps"). | §4 scene: N real windows |
| 5 | The builder judges itself | **Confirmed** | SKILL stage 11: the agent runs `tmt art compare` and scores itself against the playbook's 7 rules. Trial output compare-4 shipped with a polybar imitation, stepped cava and a fake music card. | §6 blind judge + Stop hook |
| 6 | There is no benchmark | **Confirmed** | The `evals/` cases test triggers and process (`no-direct-config-edit`, `layout-only-keeps-style`…), never visual fidelity. PLAN §5d item 12 ran 2 ad-hoc blind trials and recorded no scores. | §6 bench |
| 7 | **New: scope leak to the desktop** | Added | The playbook row "Floating pill top bar → tab bar". The trial `brief.md` asked for a "top pill bar", which copied polybar into the tab row. That breaks "terminals only". | Refspec has no bar field; the judge masks everything outside terminal boxes |
| 8 | **New: content substitution** | Added | The why-per-user-need rule pushes personal stand-ins: a git log instead of a playlist, a Windows logo instead of the Void ASCII. The reference's *content kind* is part of the look. | Rubric element `content`; `widgets.json` maps each role to a tool that looks the same |
| 9 | **New: no exact values anywhere** | Added | No path from a reference to numbers. Example: o7p1ff's pinned commit gives padding 20, size 10.0, bg `#202734`, fg `#CBCCC6`, picom corner-radius 0, shadow-radius 15 **[V this session]**. The agent guessed all of these. | §3 parsers |
| 10 | **New: the workflow spends the budget on paperwork** | Added | 13 stages, a 294-line SKILL.md and 1,098 lines of references. The run folder holds brief/anchor/look/why files, and one look→compare pass. | §2: about 6 steps, iteration in trial mode |
| 11 | **New: unfair comparison** | Added | `tmt art compare` puts the whole desktop screenshot next to one window. No masking, no scale or aspect normalization, no per-window crop. | §6.2 masks and composite shot |

---

## 2. Target architecture

### 2.1 Principles
1. **Reproduce first, adapt second.** Every build starts from a real 5/5 reference. If the user gives none, `tmt inspire "<words>"` proposes the top 3 matching 5/5 references (with thumbnails) and the user picks one. Adaptations ("in purple", "no music") are an explicit `adapt` block applied after reproduction.
2. **Terminals only.** The refspec has no bar, launcher, WM or wallpaper fields. The desktop is context (`backdrop`) and is never built.
3. **Pixels are the arbiter.** Repo values are preferred but checked against the screenshot. Drifted repos lose (pzs6wb's history was rewritten **[V]**).
4. **Judged by someone else.** The builder never scores itself. A run is "done" only with a `judge.json` that passes, or with an explicit report of the gap.
5. **Trial mode is isolated; keep mode is gated.** Trials write only under the run folder and launch isolated processes. Installing the look (launcher, profiles, tool configs in their real locations) uses the existing plan/approve engine unchanged.

### 2.2 Agent workflow (new SKILL.md, ~100 lines)

```
0  tmt status / tmt new                       (unchanged)
   tmt detect                                 (unchanged: OS, terminals, tools, screen work area + DPI)
1  pick:  user gives image/URL/id  -> go;  else  tmt inspire "<words>" --top 3  -> user picks
   (ask at most ONE question, and only if two readings lead to different references)
2  tmt ref <id|url|image>                     -> run/ref/{ref.png, ref-masked.png, refspec.json, repo/…}
   agent: open ref.png, fill refspec fields marked "todo" (programs, content, focal), then
   tmt ref check [--os <os>]                  -> schema valid, every window resolves to a tool on this OS
3  tmt reproduce [--terminal wezterm]         -> run/scene/{scene.json, w-<id>.lua…, config/…, launch.cmd|.sh}
   (lists missing tools: ask the user ONCE for the install list, then stage installs)
4  tmt scene open --ttl 300                   -> launches the trial windows (isolated, see 2.3)
   tmt shot --scene                           -> run/shots/<n>/{raw.png, masked.png, rects.json}
   judge: spawn agents/judge.md (or `tmt judge --headless`) with ONLY ref-masked.png, masked.png,
          refspec.elements, rubric  -> run/shots/<n>/judge.json (+ metrics from kit/score.js)
   loop: fix the lowest-weighted-score element (edit refspec or scene files), back to 4.
         stop when pass (6.3), or after 5 iterations: report the remaining gaps honestly.
5  keep: tmt keep  == stage the scene's files into their real targets + launcher shortcut
   -> tmt plan -> show plan -> user says yes -> tmt approve <hash> -> tmt apply -> tmt verify -> tmt measure
6  report: side-by-side (ref vs result), the judge table, and what differs and why
   (tmt restore undoes, unchanged)
```

### 2.3 Trial mode vs keep mode (safety)

| | Trial (`tmt scene open`) | Keep (`tmt keep` → plan/approve/apply) |
|---|---|---|
| Files written | `~/.tweak-my-term/runs/<id>/scene/**` only | Real targets (launcher, optional WT profile entries, tool configs), each with its diff in the plan |
| Terminal config | `wezterm --config-file run/scene/w-<id>.lua start --always-new-process --class tmt-<run>-<id> …`. Never reads or writes `~/.wezterm.lua` | Scene folder copied to `~/.tweak-my-term/looks/<name>/`; launcher `.cmd`/`.lnk` (Win), `.command` (mac), `.desktop`/script (Linux) |
| Tool configs | Per-window env: `XDG_CONFIG_HOME=run/scene/config` (cava honors it on Windows **[V catalog config.c]**; others **[U]**), or explicit flags (`cava -p`, `fastfetch -c`) | Same files under the look folder; the user's own `~/.config/*` stays untouched unless the user asks |
| Windows Terminal | **Never touched in trials** (WT has no `--config-file`; fragments may write stubs **[U]**) | Optional backend: profiles appended through plan/approve. Never `defaultProfile`, `startupActions` or `launchMode` (existing `startupChanges()` guard stays) |
| Closing | Never kill or close any terminal. Proposed: each pane program runs under `tmt scene run --ttl N -- <cmd>`, which ends **its own child program**. With `exit_behavior="Close"` the pane closes, and the isolated wezterm-gui exits when its last window closes. **Needs the user's OK (Q2).** Without it, windows stay open for the user to close. | n/a |
| Installs | Only from the list the user agreed to (`--allow-installs`, unchanged) | Same |

### 2.4 Keep / cut / rewrite

**skills/setup/**
- `SKILL.md`: **rewrite** (294 → ~100 lines) to the flow in 2.2. Keep the safety rules section verbatim (never write live configs directly; trial windows never touch defaults; never kill; free tools; no secrets).
- `references/brief.md`: **shrink** to ~15 lines (the reference is the brief; ask at most one question).
- `references/anchor.md`, `style.md`, `fit.md`, `parts.md`, `render.md`, `layout.md`, `polish.md`: **delete**. Their useful facts move into the new `reproduce.md` (refspec fields, filling gaps, the fix loop) and `terminals.md`.
- `references/design.md`: **delete**. Move the few build facts into `terminals.md`.
- `references/playbook.md`: **rewrite as `terminals.md`**. Per-terminal and per-OS build facts only. **Remove the "Desktop idea → terminal version" table and the "Floating pill top bar → tab bar" row.** Remove the 7 self-scoring rules.
- `references/moods.md`: **keep, trimmed**. It now maps mood words to reference ids for `tmt inspire`.
- `references/performance.md`: **keep**.
- **New:** `references/reproduce.md`, `references/rubric.md` (shared with the judge).

**agents/**: **new** `judge.md` (blind scorer; tools: Read only; inputs listed in 6.5). Keep `inspiration-scout.md` (finding references) and `terminal-auditor.md` (doctor).

**engine/**
- `run.js`: **cut** `asked`, `references`, `savedRefs`, `designSteps`, `undecided`, `lookGaps`, `layoutSame` and the elements-why logic from `plan()` and its output. **Keep** stage/plan/approve/apply/verify/measure/restore, `startupChanges` (startup takeover guard), `fontsMissing`, `toolsMissing` (re-pointed to `scene.json`), `brokenString`, install consent, hash approval.
- `hook.js`: **change** the Stop hook. In a run with a `scene/`, block stop until the latest shot has a `judge.json`, then require the final message to include its score (a result gate, replacing the process gates). Keep the applied→verify→measure blocks.
- `shot.js`: **extend** with `--scene`. Find windows by class `tmt-<run>-*`, read `DWMWA_EXTENDED_FRAME_BOUNDS`, raise the windows without activating them, capture the union rect from the screen so the capture includes DWM corners, shadow and acrylic, write `raw.png`, `rects.json` and `masked.png`. Keep PrintWindow per window as the fallback when windows overlap.
- **New** `engine/scene.js`: open, place and run-with-TTL. **New** `engine/win32.js`: the shared PowerShell Add-Type templates (window enumeration, SetWindowPos, DWM get/set) used by shot.js and scene.js. Processes go through `engine/sys.js` and paths through `engine/paths.js`, as now.
- `cli.js`: add `ref`, `reproduce`, `scene`, `judge`, `keep`. Drop or retire `look` (refspec + scene replace look.json), and `wallpaper` from the main path (the code can stay).

**kit/**
- **Keep**: color, palette, image, png, raster, sixel, ascii, contrast, bonsai and clock (they are the Windows ports), parts (extended), inspire (search), dash (now the **single-window fallback** for Wayland and for "one window" requests), art compare.
- **Demote** (off the main path, no deletion needed): scene.js (wallpaper painter), wallpaper.js, treat.js, preview.js.
- **New**:
  - `kit/ref.js`: skeleton + repo pin + fetch.
  - `kit/refparse.js`: config parsers.
  - `kit/refmeasure.js`: pixel sampling per box.
  - `kit/mask.js`: mask outside boxes/rects, crop, letterbox to a common size.
  - `kit/score.js`: layout IoU, palette ΔE2000, background ΔE, SSIM.
  - `kit/player.js`: ncmpcpp-style now-playing/playlist port for Windows.

**catalog/**
- **New** `catalog/widgets.json`: role → ordered candidates per OS `{tool, args template, fidelity 1-5, note}` plus flag translation (e.g. `tty-clock -c -C 4` → `tmt art clock --color <ansi4>`).
- **New** `catalog/bench/bench.json`: ids, crop, split, why chosen. **New** `catalog/bench/<id>.refspec.json`: facts only, with no repo owner names; the repo URL is resolved at runtime from the dataset.
- **Update** the cbonsai, tty-clock and cmatrix Windows notes to point to the kit ports and cmatrix-win.
- **Add entries**: neovim, clock-rs, cmatrix-win, mpd/ncmpcpp (Linux/mac), chafa, cowsay, and musikcube if verified.
- `design-study.json`: mark the `build` field **deprecated**, because it encodes the pane cramming.

**schemas/**: **new** `refspec.schema.json` and `scene.schema.json`. Retire `look.schema.json` after M6.

**evals/**: **keep** the safety and trigger evals. **New** `evals/bench/results.jsonl`.

**tools/**: **new** `tools/bench.js` (reuses `rehearse.js`'s sealed-HOME `claude -p` harness).

---

## 3. Reference → terminal spec

### 3.1 `refspec.json` (schema `schemas/refspec.schema.json`)

```jsonc
{
  "schema": "refspec/1",
  "id": "o7p1ff",
  "source": { "dataset": "awesome-dotfiles", "image": "<screenshot url>", "posted": "2021-06-25",
              "repo": { "url": "<from dataset at runtime>", "commit": "2ee21631…", "pin": "until post+14d",
                        "license": null, "status": "pinned|head-only|wrong-repo|gone|gitlab" } },
  "frame": { "image": [1920, 1080], "crop": [0, 0, 1, 1] },        // normalized; collages / 2 monitors
  "backdrop": { "kind": "flat", "color": "#4c566a" },               // context only, never built
  "defaults": {                                                     // every window inherits
    "font": { "family": "monospace", "class": "mono|pixel|nerd", "size_pt": 10, "cell_px": [8, 17] },
    "padding_px": [20, 20], "opacity": 1.0, "blur": false,
    "palette": { "bg": "#202734", "fg": "#CBCCC6", "cursor": "#…", "ansi": ["#…", "… 16"] },
    "border": { "width_px": 0, "color": null }, "radius_px": 0, "shadow": { "radius_px": 15 },
    "titlebar": "none|strip|tabbed", "gap_px": 12
  },
  "windows": [
    { "id": "clock", "box": [0.18, 0.27, 0.30, 0.13], "cells": [52, 9],
      "role": "clock",                                              // widgets.json key
      "program": { "tool": "tty-clock", "args": ["-c", "-C", "4"], "from": "repo:.config/bspwm/autostart:14" },
      "content": "big centered HH:MM, accent pink, date below",
      "style": { "palette": { "fg": "#…" } },                        // overrides of defaults
      "focal": true }
  ],
  "elements": [                                                     // the judge's checklist (6.3)
    { "id": "composition", "check": "4 windows, 2 columns, top row short (clock, music), gaps ~12px" },
    { "id": "w.clock", "check": "tty-clock style block digits, pink" }
  ],
  "provenance": { "defaults.padding_px": "repo:.config/alacritty/alacritty.yml",
                  "defaults.gap_px": "measured", "windows.clock.content": "vision" },
  "adapt": {}                                                       // user changes applied after reproduction
}
```

### 3.2 How `tmt ref` produces it
1. **Skeleton.**
   - Look up the id in the dataset cache (`rices.json`: image URL, post date, repo), `design-study.json` (palette guesses, mood, prose per element) and `annotations.json` (boxes, shows, surface, layout).
   - All 10 bench ids are annotated **[V]**.
   - Download the screenshot to `run/ref/ref.png` (state dir, never committed). Compute `frame.crop` from the union of boxes plus a margin; this matters for the collages (16xincq, i60b10).
2. **Repo at post date** (`kit/parts.js` extended).
   - Find the commit via `commits?until=<post+14d>&per_page=1`, then the tree at that commit.
   - Download only matching files into `run/ref/repo/`: terminal configs (alacritty yml/toml, kitty.conf, wezterm.lua, foot.ini, ghostty, Xresources, st `config.h`), tool configs (cava, ncmpcpp, neofetch/fastfetch, btop, tty-clock flags), WM spawn lines (bspwmrc, i3 config, autostart, sxhkd, hyprland.conf) and the compositor (picom.conf).
   - Probe of all 122 5/5 entries **[V this session]**:
     - 102 GitHub repos reachable, 16 gone, 4 on GitLab;
     - 85 have a commit at or before post+14d;
     - 75 have a terminal config at that commit, and 90 have any terminal/tool/WM config;
     - 12 point at the wrong repo (pjq2jd → a vim theme, ufyxr2 → upstream bspwm, c16pxi → pywal…);
     - only 40 declare a license.
   - So repos give real values for roughly 60-75% of references, and pixels plus vision cover the rest.
3. **Deterministic parsers** (`kit/refparse.js`, zero-dep, regex and line based; Lua is never executed). They extract:
   - font family and size, padding, opacity, the 16 colors and cursor color;
   - st `colorname[]`, `borderpx` and font string;
   - picom `corner-radius`, `shadow-radius`/offsets, opacity-rules and blur (the source of per-window rounding and translucency on X11 rices);
   - WM gaps (`bspc config window_gap`, i3 `gaps inner`), border width and colors (`bspc config border_width`, `client.focused`);
   - spawn lines (`alacritty --class X -e cmd`, `st -g 80x24+10+10 -e cmd`, `kitty -e`), which map windows to programs;
   - cava `bars/bar_width/bar_spacing/gradient_color_*`, ncmpcpp `progressbar_look/colors/visualizer_*`, and neofetch `ascii_distro/colors`.
4. **Pixel measurements** (`kit/refmeasure.js`) inside each box:
   - background color as the mode color;
   - border width and color by scanning the edges;
   - corner radius from the corner pixels against the backdrop;
   - gaps between neighboring boxes in px;
   - approximate cell height from text-row periodicity;
   - the top-5 foreground colors in Lab.
   - Each value is written with `provenance: measured`. **When a repo value contradicts a measurement by more than a threshold (ΔE > 12 for colors, ±30% for sizes), the measurement wins and the conflict is logged**, because of drift.
5. **Vision fill.** Fields still `todo` (role, program, content, focal, titlebar style) are filled by the agent looking at `ref.png` and marked `provenance: vision`.
6. **`tmt ref check --os <os>`** checks four things:
   - the schema is valid;
   - each window's `role`/`tool` resolves in `widgets.json` to an installed or installable free tool on that OS;
   - the elements cover all windows;
   - the crop aspect is known.

### 3.3 Mapping refspec → terminal config (compiler, `engine/scene.js` + `kit/…` emitters)

| refspec | WezTerm (primary, all OSes) | Windows Terminal (keep-mode option) | kitty / Alacritty / Ghostty (single-window or user choice) |
|---|---|---|---|
| font family/size | `font = wezterm.font(...)`, `font_size` | profile `font.face/size` | `font_family/font_size` · `font.normal/size` · `font-family/size` |
| padding | `window_padding` | `padding` | `window_padding_width` · `window.padding` · `window-padding-x/y` |
| palette | `colors = {…}` | `schemes[]` + `colorScheme` | `color0..15` · `[colors]` · `palette` |
| opacity/blur | `window_background_opacity`, `win32_system_backdrop` **[U behavior]**, `macos_window_background_blur` **[U]** | `opacity`, `useAcrylic` | `background_opacity` · `window.opacity` · `background-opacity` |
| border | `window_frame.border_*_width/_color` **[V since 20220903]** | none per profile; DWM border color cross-process **[U]** | kitty draws borders only between its own panes **[U]**; Alacritty none |
| radius | Win11 DWM default or corner preference **[U]** (spike M1); macOS native | Win11 default **[U]** | n/a |
| titlebar strip (i3 style) | `enable_tab_bar=true`, `use_fancy_tab_bar=false`, retro tab bar showing the window title | tab row | kitty tab bar · none · none |
| background image (translucent card over wallpaper) | `window_background_image` / `background` layers per window config | `backgroundImage` per profile | kitty `background_image` · Alacritty none · Ghostty `background-image` **[U]** |
| program | `default_prog` / `start -- cmd`, env via `set_environment_variables` **[U re-check]** | `commandline` | `-e` |

**Scale rule.** Fit the crop's aspect into the target work area (letterbox, centered). Window px rect = box × fitted area. The font size is chosen so that each window holds the reference's `cells` (columns × rows). Density then matches whatever the user's DPI and resolution, which avoids the common "too sparse at 4K" failure.

---

## 4. Multi-terminal composition per OS (terminals only)

**Backend decision.** A WezTerm "scene" is the default everywhere.
- Why: one config language on 3 OSes; per-process isolation (`--config-file`, `--always-new-process`); per-window class for finding windows (`--class` changes the window class on X11 and Windows **[V]**); initial position (`--position screen:x,y | main:x,y | NAME:x,y` **[V]**, not Wayland); exact size (`window:set_inner_size` **[V changelog]**); colored borders (`window_frame.border_*` **[V]**); background images.
- Tradeoff: users without WezTerm need one free install (MIT). WezTerm stable is 20240203, an old release cadence **[U current status]**.
- One process per window (not `spawn_window` × N in one process) because each window can then have different colors, opacity and background without relying on `set_config_overrides` per window **[U for background]**.

| | Windows 11 (this machine) | macOS | Linux X11 | Linux Wayland |
|---|---|---|---|---|
| Launch | `wezterm --config-file w-<id>.lua start --always-new-process --class tmt-<run>-<id> --position screen:X,Y -- <cmd>` **[V flags]** | same **[V flags; run U]** | same, or kitty/alacritty with `--position` / `window.position` **[V docs]** | same, but position is ignored **[V docs]** |
| Exact size | per-window `gui-startup`: `mux.spawn_window{position, width, height}` **[V since 20230320]** + `set_inner_size(px)` **[V]**. Finisher: Win32 `SetWindowPos` by class (standard API) **[U here]** | same, or osascript System Events (needs Accessibility) **[U]** | same, or `xdotool`/`wmctrl` (free) **[U]** | none |
| Tiling WM present | n/a (no WM in scope) | n/a | Default: the WM tiles our windows (many refs *are* tiled, e.g. jcsghb). Floating placement only through an opt-in scoped rule from `catalog/window-managers/*/recipes/window-rules.md`, as a WM config change through plan/approve | sway/hyprland tile N windows themselves. GNOME/KDE: **fallback** to one window with `kit/dash` cards or zellij frames, labeled lower fidelity |
| Border | `window_frame.border_*` **[V]**. DWM `DWMWA_BORDER_COLOR` (34) cross-process **[U, conflicting reports]** | `window_frame.border_*` | same | same |
| Corners | Win11 rounds standard top-level windows; whether WezTerm with `window_decorations="RESIZE"` vs `"NONE"` gets rounded or square **[U]**. `DWMWA_WINDOW_CORNER_PREFERENCE` (33) cross-process **[U]**. **Most bench refs have square corners**, so "Win11 rounds for free" is a liability unless DONOTROUND works | native rounded | compositor's (out of scope) | compositor's |
| Shadow | DWM default for framed windows **[U]** | native | compositor | compositor |
| Translucency | opacity + `win32_system_backdrop` **[U]** | opacity + blur **[U]** | needs a compositor (user's) | compositor |
| Gaps show | the user's desktop (Q1) | same | same | same |
| Capture | screen region of the union of `DWMWA_EXTENDED_FRAME_BOUNDS`, windows raised with `SWP_NOACTIVATE`, then masked. PrintWindow per window as fallback (loses corners and shadow) | `screencapture -R` (Screen Recording permission) **[U]** | `import`/`maim` + window rects via `xwininfo` **[U]** | `grim` (wlroots) **[U]** |

**Translucent cards over a wallpaper (pzs6wb, tc3kd0).** Two modes in `refspec.defaults.surface`:
- `see-through` (default): real opacity and blur, showing the user's own desktop;
- `shared-image`: each window gets its own pre-cropped slice of one screen-sized image as `window_background_image`, so the windows read as panes onto one wallpaper. It works in WezTerm, WT, kitty and Ghostty, but not Alacritty.

Any image is downloaded into the run for personal use and never committed (AGENTS.md rule).

---

## 5. Tool coverage (widgets seen in the 5/5 references)

| Widget (refs) | Linux | macOS | Windows | License | Windows install | Fallback / port | Status |
|---|---|---|---|---|---|---|---|
| System fetch (all) | fastfetch, neofetch | fastfetch (brew) | fastfetch, installed 2.71 | MIT | winget/scoop | `--logo <ref distro>` + structure config mimicking neofetch/pfetch | install **[V]**; logo names **[U]** |
| Clock: tty-clock (o7p1ff, pzs6wb, pgyovf) | tty-clock | brew tty-clock | **kit `tmt art clock`** (in repo); clock-rs (cross-platform); tclock (cargo only) | BSD-3 / Apache-2.0 / MIT | none for kit; cargo needs Rust (~1 GB, avoid) | kit clock | kit **[V repo]**; clock-rs Windows **[V README]**; prebuilt binary **[U]** |
| Bonsai: cbonsai (pzs6wb, otuczr) | cbonsai | brew | **kit `tmt art bonsai`** (cbonsai-like, cbb26d5); gobonsai | GPL-3 / MIT | none | kit | kit **[V repo]**; gobonsai Windows binary **[U]** |
| Visualizer: cava (6 of 10) | cava | brew (needs loopback or `tap` on 14.2+) | cava 1.0.0, installed, not on PATH | MIT | winget `karlstav.cava` | — | **[V]** |
| Music: ncmpcpp+mpd (o7p1ff, ufyxr2, oyf8s0, pzs6wb, i60b10) | ncmpcpp + mpd | brew | **no native ncmpcpp.** Options: WSL distro + ncmpcpp (heavy, Q3); musikcube **[U]**; **kit `tmt art player`** (new port: ncmpcpp-style columns and progress bar; data from the Windows media session **[U API]** or a local folder) | GPL-2 | WSL: several GB | kit player | mpd Windows binaries **[V]**; rmpc is Linux-only **[V]** |
| Monitor: btop/htop/ytop/top (ol1cep, jcsghb, 16xincq, i60b10) | btop / htop | brew | btop4win, installed 1.0.5 | Apache-2.0 | winget `aristocratos.btop4win` / scoop `btop` | btop theme generated from the palette; htop look via btop preset **[U fidelity]** | **[V]** |
| Matrix: cmatrix (jcsghb, ol1cep) | cmatrix | brew | cmatrix-win (native port, same flags) **[U build]**; rusty-rain | GPL-3 / Apache-2.0 | rusty-rain: winget `cowboy8625.rusty-rain` | rusty-rain | rusty-rain **[V catalog]** |
| Pipes: pipes.sh (ufyxr2) | pipes.sh | brew | pipes-rs 1.6.4 | MIT / BlueOak-1.0.0 | winget `lhvy.pipes-rs` | — | **[V catalog]** |
| File manager + image preview (ufyxr2, 16xincq) | ranger / lf / yazi | yazi | yazi | GPL-3 / MIT | winget `sxyazi.yazi` | — | install **[V catalog]**; preview in WezTerm on Windows **[U]** |
| Editor (tc3kd0, oyf8s0, 16xincq, i60b10) | neovim | neovim | neovim | Apache-2.0 / Vim | winget **[U id]** | ref colorscheme from the repo or a ports.json scheme | **[U]** |
| Pixel or ASCII art, images (oyf8s0, i60b10, otuczr) | chafa / timg | `wezterm imgcat` | `wezterm imgcat` (built in), kit sixel/ascii | LGPL-3 / GPL-2 / MIT | none | kit | imgcat **[V docs nav]**; chafa Windows **[U]** |
| Quote/cowsay box (otuczr, i60b10) | cowsay | brew | `npx cowsay` (Node is already required) or a kit text card | GPL-3 / MIT | none | kit dash text | **[U npm]** |
| Logs / tree / static text (ol1cep) | tail, tree | same | `eza --tree` (installed), `Get-Content -Wait` | MIT | — | kit text | **[V installed]** |
| Git graph (oyf8s0) | tig / git log --graph | same | `git log --graph` (installed) | GPL-2 | — | — | **[V]** |
| Status strip inside a window (oyf8s0 tmux bar) | tmux | tmux | zellij 0.46 installed, or the WezTerm retro tab bar used as a status line | ISC / MIT | — | — | **[V installed]** |
| Prompt | starship | starship | starship 1.27 installed | ISC | — | map the ref's prompt to a starship preset | **[V]** |
| Font | Nerd Fonts / pixel fonts (`tmt stage font`) | same | same | OFL / MIT | engine | — | existing |

`catalog/widgets.json` encodes this table as role → ordered candidates per OS with fidelity, so `tmt ref check` and `tmt reproduce` choose deterministically. Hand-written stand-in scripts (git log as a music card) are banned in `reproduce.md`; the judge penalizes them through `content`.

---

## 6. Benchmark and judge

### 6.1 Bench set (all 5/5 and annotated **[V]**; screenshots viewed this session)

| id | split | windows | what runs | surface / frame | repo path | why it is in |
|---|---|---|---|---|---|---|
| pzs6wb | dev | 5 bento | fetch, clock, bonsai, cava, music | rounded, translucent over wallpaper, One Dark green | history rewritten; HEAD is now a Hyprland/Ghostty setup **[V]** → pixels + vision | baseline exists (compare-4, dash1) |
| o7p1ff | dev | 4 grid | tty-clock, fetch+shell, ncmpcpp, cava | square, opaque, flat slate gaps | pinned `2ee2163`: alacritty.yml, ncmpcpp, neofetch, picom **[V]** | best repo-driven case |
| ol1cep | dev | 5 grid | logs, top, dot art, matrix, tree | thin blue borders on navy | pinned | thin borders, flat, dense text |
| jcsghb | dev | 3 tiled, no gaps | neofetch, cmatrix, htop | i3 title strips, green on black | pinned | tiled + title strips; crop the bottom screen |
| otuczr | dev | 1 | bonsai + quote box + prompt | white border, monochrome + green/yellow | GitLab (not probed) → pixels path | single window; the left window is a PDF viewer (excluded) |
| tc3kd0 | dev | 2 floating | vim, neofetch | frosted, rounded, translucent | pinned, MIT | glass/blur |
| ufyxr2 | dev | 4 | file manager + image preview, cava, ncmpcpp, pipes | thick crimson borders | wrong repo (upstream bspwm) **[V]** → pixels path | thick colored borders, image preview |
| oyf8s0 | **holdout** | 5 | vim+git split with status bar, pixel ricebowl, sysinfo swatches, ncmpcpp, pixel skulls | thin light borders, retro | repo is the 2bwm WM itself | pixel art, custom content |
| 16xincq | **holdout** | 5 tiled | fetch, file manager, editor, btop, cava | light paper, red borders | pinned | light theme; crop the top panel of the collage |
| i60b10 | **holdout** | 5 | fetch+art, nvim, ytop, ncmpcpp visualizer, cowsay | gruvbox pixel | pinned, MIT | crop one monitor |

Reserves: pgyovf (dense dashboard), vv0i0b (everblush, title bars), s2u052 (neon rounded cards; collage).
The holdout runs only at milestones. Fixes target element classes, never ref ids.

### 6.2 Fair comparison
- **Reference**: crop `frame.crop`, then mask everything outside the annotated terminal boxes to `#808080`.
- **Result**: the composite scene capture, masked outside the window rects (DWM bounds) the same way.
- Both are letterboxed to the same size (long side 1600).
- The judge and the metrics see only these two images, so the desktop (bars, wallpaper in the gaps, launchers) never counts in either direction.

### 6.3 Rubric (`skills/setup/references/rubric.md`, shared with `agents/judge.md`)

Scale per element:
- **0** missing or wrong kind;
- **1** present, clearly different;
- **2** same idea, many differences;
- **3** close, but a casual viewer spots differences side by side;
- **4** differences only on careful comparison;
- **5** indistinguishable at a glance.

| element | weight | what is compared |
|---|---|---|
| composition | 3 | window count, positions, proportions, gaps, alignment |
| frame | 2 | border width/color, corner radius, shadow, title strips/tabs (terminal-owned only) |
| surface | 2 | window background color, opacity, blur, image |
| palette | 3 | bg, fg and accents per window |
| type | 2 | font class (mono/pixel/nerd icons), size and density (cells per window), weight, padding |
| content | 3 | each window runs the same kind of program and reads the same (bar shapes, lists, art). Averaged per window; **a missing or substituted window caps this at 2** |
| focal | 2 | the signature piece(s) named in the refspec (bonsai, big clock, pixel art, matrix) |
| prompt | 1 | prompt style where visible (N/A redistributes its weight) |
| gestalt | 3 | "Posted side by side on r/unixporn, would people call it the same rice?" |

**Pass:** weighted mean ≥ **4.0**, no element < **3**, gestalt ≥ **4**, and the metric floors: layout IoU ≥ 0.70 and median palette ΔE2000 ≤ 12.
**Bench pass:** ≥ 8/10 refs on Windows, holdout included.

### 6.4 Deterministic metrics (`kit/score.js`, zero-dep)
- **Layout:** count match; mean IoU after optimal assignment between reference boxes and result rects (normalized to the crop).
- **Palette:** per window, k-means (k=5) in Lab, with matched mean ΔE2000.
- **Background:** median per window, ΔE.
- **Structure:** SSIM on 128-px grayscale per window (informational).
- If the judge gives composition ≥ 4 while IoU < 0.5, or palette ≥ 4 while ΔE > 20, the result is flagged `disagree` for a human look.

### 6.5 Judge protocol
- **Who:**
  - inside a session, the agent spawns `agents/judge.md` (fresh context, Read-only tools);
  - in the bench, `claude -p` with the same prompt file (`tools/bench.js`).
  - Model: start with a Sonnet-class model. Use a smaller one if calibration holds, and Opus only if the std is too high. Model ids are **[U]** and must be confirmed in the docs at build time.
- **Input:** `ref-masked.png`, `masked.png`, `refspec.elements` (the checks) and the rubric. **No** brief, builder notes, file names that reveal the run, or config files.
- **Output** (`judge.json`): `{element: {score, evidence (≤15 words), fix (≤15 words)}}`, plus `gestalt` and the single most impactful fix.
- **Runs:** 3; median per element. Spread > 1 on any element triggers a 4th run.
- **Calibration** (M0 acceptance), each case run 3×:

  | case | target |
  |---|---|
  | pzs6wb ref vs itself (re-encoded and resized) | ≥ 4.7 |
  | pzs6wb vs a default empty WezTerm window | ≤ 1.0 |
  | pzs6wb vs o7p1ff (similar content, different style) | ≤ 2.5 |
  | pzs6wb vs compare-4 and vs dash1 | recorded as the baseline (expect 1.5–2.5) |
  | weighted-score std over 3 runs | ≤ 0.4 |

  Optional: the user rates 3 pairs once, to confirm the scale matches their eye.

### 6.6 Automated blind trials (`tools/bench.js`)
Two modes:
- `bench --compiler [--split dev]`: stored `catalog/bench/<id>.refspec.json` → `tmt reproduce` → scene → shot → judge. No builder agent, so it is cheap. Use it on every compiler change.
- `bench --blind [--split all]`: a sealed `TMT_HOME` (reusing `rehearse.js`) with a builder `claude -p` that gets only the user-style request "make my terminal look like this" plus the image, and runs the real skill. The judge is a separate process. It is expensive, so run it at milestones.

Safety in both modes:
- trial mode only: isolated WezTerm processes with explicit `--config-file`; WT untouched;
- `~/.wezterm.lua` and WT `settings.json` hashes are checked before and after every ref, and the bench aborts on any change;
- no installs beyond the agreed toolset;
- windows end by TTL (Q2). If any window outlives TTL+30 s, it is logged and left open, **never killed**;
- one ref at a time;
- screenshots go to `~/.tweak-my-term/bench/<date>/<ref>/` and are never committed.

**Audio:** cava is flat in silence. The bench needs a deterministic input: either cava reading a synthetic source **[U on Windows]**, or a short free audio clip played at low volume during the shot (tell the user before playing sound). A fake visualizer is never used in the user's build.

### 6.7 Tracking
`evals/bench/results.jsonl` (committed; facts only), one line per judged shot:
`{date, tmt_commit, mode, ref, split, os, terminal, iteration, scores{…}, weighted, pass, metrics{iou, dE, bgdE, ssim}, judge{model, runs, spread}, cost{tokens, seconds}}`.
`node tools/bench.js report` prints the latest score per ref, the trend vs the previous tmt commit, and the weakest element classes across refs. It prints to stdout; there is no report file.

---

## 7. Milestones (ordered) and acceptance checks

| M | What | Files | Acceptance check | Size |
|---|---|---|---|---|
| **M0** | Judge, masks, metrics, calibration | `kit/mask.js`, `kit/score.js` (+ `test/*.test.js`), `tmt art mask`, `agents/judge.md`, `references/rubric.md`, `catalog/bench/bench.json`, `evals/bench/results.jsonl` | `npm test` green; calibration targets of 6.5 met and recorded; baseline lines for compare-4 and dash1 | S |
| **M1** | Composition spike, Windows | spike script in the scratchpad, then `engine/win32.js` | 5 WezTerm windows from per-window config files land within ±2 px of their target rects (read back via DWM bounds); `window_frame` borders visible; corners recorded per `window_decorations` value; cross-process DWM 33/34 recorded as works or refused; masked composite correct; **`~/.wezterm.lua` and WT settings hashes unchanged; nothing killed** | S |
| **M2** | Hand-built pzs6wb scene (proves the direction) | a scene folder in a run; no repo code yet beyond M0/M1 | judge weighted ≥ 3.5 **and** ≥ baseline + 1.0. If not, the judge's top fixes reorder M3–M5 | S |
| **M3** | `tmt ref` + refspec | `schemas/refspec.schema.json`, `kit/ref.js`, `kit/refparse.js`, `kit/refmeasure.js`, `parts.js` pin | the 7 dev refs produce valid refspecs; for pinned repos ≥ 70% of `defaults` fields have provenance repo or measured; parser tests on **self-written** fixtures (no third-party files) | M |
| **M4** | Compiler + scene (WezTerm; Windows first, mac/X11 code paths) | `engine/scene.js`, `schemas/scene.schema.json`, `shot.js --scene`, `cli.js` (`reproduce`, `scene`, `judge`) | `bench --compiler --split dev` mean ≥ 3.5 with **zero** agent edits | M |
| **M5** | Widget coverage | `catalog/widgets.json`, `kit/player.js`, catalog entries, cava/btop/fastfetch emitters | `tmt ref check --os windows` resolves every window of all 10 refs; `npm run check` green | M |
| **M6** | Agent loop + skill rewrite + gate swap | `SKILL.md`, references cut/merge, `run.js` gate removal, `hook.js` judge gate, `tmt keep` | `npm run check` green; safety evals pass; `bench --blind --split dev` ≥ 5/7 pass, mean ≥ 4.0 | M |
| **M7** | Holdout + WT backend | `--terminal wt` emitter (profiles via plan/approve, `wt -w … --pos --size` launcher **[V flags]**) | holdout ≥ 2/3 pass; WT within 0.3 of WezTerm on o7p1ff, jcsghb, otuczr (or the gap is documented) | M |
| **M8** | Linux/macOS evidence | CI job (Xvfb + WezTerm software front end **[U feasibility]**), manual macOS run | scores recorded for 3 refs on Linux X11; claims ledger updated | M |

**Redesign exit:** blind bench ≥ 8/10 on Windows, holdout included, and no safety eval regressions.

**Do first this session (in order):**
1. **M0** (about 2 h).
   - Build mask + score + judge prompt.
   - Calibrate on images already on disk: the pzs6wb reference, compare-4, dash1 and o7p1ff.
   - The output is the first honest number for today's state.
2. **M1 spike** (about 1–2 h). No installs are needed: WezTerm, cava, btop4win and fastfetch are present, and the kit has bonsai and clock.
3. **M2** pzs6wb by hand: five real windows, real programs, real values → judge.
   - This puts a measured before/after in front of the user today.
   - It also tests the architecture before any compiler is written.

---

## 8. Risks and open questions

**Questions for the user (only these):**
1. **Gaps.** The gaps between windows show your own desktop (we never change the wallpaper). Is that OK? Or may a look include an optional full-screen **backdrop terminal window** behind the cards (it is a terminal and closes with the look)? It matters for flat-background refs (o7p1ff, ol1cep).
2. **Trial windows closing themselves.** May trial programs end on a timer, so their isolated WezTerm windows close on their own? No terminal or session process is ever killed. Without this, every trial leaves windows for you to close and the bench cannot run unattended.
3. **One-time Windows toolset for the bench.** pipes-rs, rusty-rain (or cmatrix-win), yazi and neovim via winget, all free. No Rust toolchain: clock and bonsai use the kit ports. **WSL + ncmpcpp** (several GB) or the kit player port for music? The default proposal is the port.
4. **WezTerm as the default terminal for multi-window looks** on Windows, with WT only as a keep-mode option, since WT cannot run isolated trials.

**Risks:**
- **DWM cross-process may be refused.**
  - Borders then come from WezTerm `window_frame` **[V]**.
  - Square-corner refs (most of the bench) may keep Win11 rounding, a hit on `frame`.
  - The spike decides this before any compiler work.
- **Judge leniency or variance.** Mitigations: masks, metric floors, calibration with negative controls, 3-run median, and an occasional human spot check.
- **Overfitting to the bench.** Mitigations: the holdout split, and fixes by element class only.
- **Repo drift, wrong links, gone repos** (of 122: 17 have no commit at the post date, 12 hold no terminal/tool/WM config, 16 are gone, 4 GitLab ones are unprobed). Pixels plus vision are the fallback and the arbiter.
- **Licenses.** Only 40 of 102 repos declare one. Take values, not files. Files are fetched into the user's run for personal use only. Nothing third-party is committed.
- **Cost.** Blind agent runs are expensive (the builder's token use is unmeasured). Iterate with `--compiler` and use `--blind` at milestones. Judge ≈ 2 images + rubric per run × 3 runs; log the tokens.
- **Performance.** Five WezTerm processes cost memory/GPU and startup time **[U]**. Measure in M1 and report it in `tmt measure`.
- **Screen mismatch.** A small laptop or an odd aspect ratio can make a 5-window bento cramped. Letterbox plus the cell-density rule; refspec `adapt` can drop windows when the user asks.
- **Wayland and macOS stay unverified** until M8. On GNOME/KDE Wayland the single-window fallback is an honest downgrade.
- **Audio-dependent widgets** need a signal for fair shots (6.6).
- **Data honesty.** Fetch info lines show the user's real system. The ASCII logo follows the reference (an art element). This is stated in the report, not asked.

---

## Appendix A: claims ledger

**Verified [V]**
- WezTerm `start --position` forms (`x,y`, `screen:`, `main:`, `active:`, `NAME:`, percentages; not Wayland), `--class` (sets the window class on X11 and Windows), `--always-new-process`. Sources: wezterm.org/cli/start.html; changelog 20220408.
- WezTerm `window_frame.border_{left,right}_width/_color`, `border_{top,bottom}_height/_color`, since 20220903. Source: wezterm.org/config/lua/config/window_frame.html.
- WezTerm `mux.spawn_window{…, position}` (position since 20230320; spawn_window since 20220624); `window:set_position` (no effect on Wayland) and `window:set_inner_size`; `set_config_overrides` is per window and applies to GUI options. Sources: wezterm.org spawn_window, set_position and set_config_overrides pages; changelog.
- Windows Terminal `wt --pos x,y`, `--size c,r`, `-w <name>`. Source: learn.microsoft.com/windows/terminal/command-line-arguments.
- Alacritty `window.position` (px, not Wayland), `window.dimensions`, and no background image. Source: alacritty.org/config-alacritty.html.
- kitty `--position` places only the first OS window and never works on Wayland. Source: sw.kovidgoyal.net/kitty/invocation.
- Ghostty `window-position-x/y`: macOS only, GTK unsupported. Sources: ghostty(5) man page; ghostty issue #3362.
- `DWMWA_WINDOW_CORNER_PREFERENCE`=33 (0 default, 1 do-not-round, 2 round, 3 round-small) and `DWMWA_BORDER_COLOR`=34, Win11 22000+. Source: learn.microsoft.com dwmwindowattribute.
- cava: MIT, winget `karlstav.cava` 1.0.0, installed at `%LOCALAPPDATA%\cava`, honors `XDG_CONFIG_HOME` on Windows. Source: catalog/tools/cava (config.c).
- btop4win: Apache-2.0, installed via scoop. fastfetch: MIT, installed 2.71. starship 1.27, zellij 0.46, eza and lazygit installed. Source: detect.json.
- pipes-rs (BlueOak-1.0.0, winget `lhvy.pipes-rs`), rusty-rain (Apache-2.0, winget), clock-tui (MIT, cargo only), yazi (MIT, winget). cbonsai, tty-clock and cmatrix have no native Windows build. Source: catalog/tools/*/tool.json.
- mpd has official Windows binaries (musicpd.org). rmpc is Linux-only (its README). clock-rs is cross-platform, Apache-2.0 (its README).
- Repo probe of the 122 5/5 entries: 102 reachable, 16 gone, 4 GitLab; 85 pinnable at post+14d; 75 with a terminal config; 90 with any config; 40 licensed. Source: this session via `gh api` (regex counts are approximate). Raw data: scratchpad `repoprobe.json`.
- o7p1ff at `2ee2163`: alacritty padding 20/20, size 10.0, bg `#202734`, fg `#CBCCC6`; picom corner-radius 0, shadow true, shadow-radius 15. pzs6wb: `commits?until` is empty (history rewritten) and HEAD holds a later Hyprland/Ghostty/WezTerm setup. ufyxr2 → upstream bspwm; pjq2jd → a vim theme. Source: this session.
- All 10 bench ids are annotated with boxes. Source: annotations.json. The screenshots were viewed this session.

**Unverified [U]** (each needs a spike or a docs check before it is relied on)
- Cross-process `DwmSetWindowAttribute` (corners 33, border 34) on another app's window.
- Win11 corner and shadow behavior for WezTerm with `window_decorations` `RESIZE` vs `NONE`.
- `win32_system_backdrop` acrylic plus opacity behavior on this build. macOS blur option.
- Screen-region capture including acrylic and DWM corners. `SetWindowPos` by class on WezTerm windows.
- Windows Terminal fragments writing stubs into `settings.json`; WT portable-mode isolation.
- `set_config_overrides` for per-window background (avoided by the one-process-per-window design). `set_environment_variables` behavior re-check.
- XDG_CONFIG_HOME honored by tools other than cava on Windows; btop4win config-path override.
- gobonsai Windows binaries; cmatrix-win build quality; clock-rs prebuilt Windows binary; musikcube, ncspot and termusic on Windows; MSYS2 cbonsai/ncmpcpp; Neovim winget id; `npx cowsay`; chafa on Windows; yazi image preview in WezTerm on Windows; fastfetch `--logo` names; Windows media-session API for the player port.
- A synthetic audio input for cava on Windows.
- macOS: `screencapture -R` permission flow, osascript placement (Accessibility), kitty multi-process placement.
- Linux X11 bench in CI (Xvfb + WezTerm software rendering).
- Judge reliability and variance, model ids and pricing (confirm in the docs when building M0).
- Memory/GPU cost of 5 WezTerm processes. WezTerm release status after 20240203.
- Whether the 16 "gone" repos were renamed (404 vs redirect not distinguished).

## Appendix B: decisions (2026-11-24)
1. Gaps: a look may add a full-screen backdrop terminal window behind the cards.
2. Trial programs may end on a timer so their isolated WezTerm windows close themselves (nothing is killed).
3. Bench toolset: pipes-rs, rusty-rain, yazi, neovim via winget; music via a kit player port (no WSL).
4. WezTerm is the default terminal for multi-window looks on Windows; Windows Terminal stays untouched in trials.
