# Playbook: what makes a terminal gorgeous

Distilled from a visual study of 358 dotfiles.lol setups (323 with a usable terminal, 67
judged 5/5). Per-setup notes: `catalog/inspiration/design-study.json`; `tmt inspire <words>`
prints them as `study:` and `build:` lines.

**Scope: the terminal window only.** Those screenshots are whole desktops. Desktop bars,
docks, launchers, widgets and window-manager gaps are not ours to change; they are a source
of ideas to rebuild *inside* the terminal (see "Desktop idea -> terminal version"). A build
that only looks good because of the wallpaper on the desktop has failed.

The bar is: put your screenshot next to the 5/5 references (`tmt art compare`). If it
does not hold up, it is not done.

## The seven rules (what every 5/5 shares)

1. **One palette, sampled from the art.** A dark base, one or two accents, a neutral text
   color. Take them from the wallpaper or hero image (`tmt palette`), then remap all 16 ANSI
   colors into that family. Stock ANSI colors next to a wallpaper look amateur. Named
   schemes (Gruvbox, Nord, Catppuccin, Tokyo Night, Everforest, Dracula) only work when the
   art is the same family. Rainbow is allowed in one place: the swatch strip.
2. **The same accents repeat in 3+ places.** Prompt, tab/status bar, fetch keys, monitor
   graphs, visualizer, cursor, focus border. That repetition is what makes it read as
   designed. Single-hue builds (one hue in several shades) are the most cohesive of all.
3. **One focal element.** Every screen has one loud thing: a big banner (figlet/pixel
   wordmark), a huge clock, a hero image or ASCII piece, a gradient visualizer. Everything
   else is quieter (dim labels, muted borders).
4. **Art is the differentiator.** 96% of studied setups have art; the top ones use real
   images or custom pieces (49% of 5/5s), not the default distro logo: image logo in the
   fetch (sixel/kitty), pixel sprite, figlet/gradient banner, braille/dithered portrait,
   cbonsai, recolored to the palette. A default fetch alone looks ordinary.
5. **Life: data that earns its place.** Pick 2-4 roles, not all: fetch (+ swatch strip),
   monitor (btop), visualizer (cava, 20-35% of the screen when used), music, big clock,
   file manager with image preview, weather, git. Style every one in the accents.
6. **One treatment on every box.** Same padding, border, radius and gap everywhere. Mixed
   radii or fonts across panes break it.
7. **Text readable, art uncovered.** Text sits on a dark/calm zone. A background image is
   either dimmed behind an 80-90% dark fill, or the terminal is arranged so the image
   subject is in a region without text. Never small light text over a busy bright image.

## Per element

**Font.** One Nerd Font mono, regular weight: JetBrains Mono, Iosevka, Fira Code,
Victor Mono (italics), Cascadia. 11-14pt; 16-20pt for poster-like or dashboard looks.
Line height 1.2-1.4 (calm looks 1.4+). Pixel/bitmap fonts (Terminus, Tamzen, Cozette)
for retro and duotone. Italic comments add polish. Never smaller than 10pt in a shot.

**Palette.** 3 colors carry weight. Good structures: duotone (wallpaper's two colors and
nothing else), one hue + one warm contrast (cyan + orange), greyscale + one living color,
light "paper" (cream base, ink text, 3-4 earth/pencil accents). Contrast passes for text.

**Background.** Options, in order of reliability:
(a) solid dark fill from the palette, art inside the terminal instead (image in fetch,
banner); (b) background image dimmed to ~10-30% visibility under the fill, subject placed
where text is not (alignment), (c) acrylic/translucent 70-90% with blur over the desktop.
Translucency without blur over a busy image always fails.

**Window frame.** Padding 16-40px (generous padding is the cheapest "premium" signal).
Square corners with a 1-3px accent border, or 6-10px radius without border. A different
color on the focused pane makes the screen feel alive. Hide scrollbars.

**Tabs / status bar.** Native tabs are rare in great setups; what they show instead is a
slim status line: pills or powerline segments with rounded ends, one accent pill (active
tab, mode, now-playing), dim others, Nerd icons. Workspace markers as dots, roman or
kanji numerals. One row, 20-30px. Same radius as the panes.

**Prompt.** Short. Either one glyph (chevron, lambda, `>>>` in 2-3 fading accents) or a
two-line prompt (path + git above, one arrow below); right side a dim time, exit status
or check mark. Powerline pills are fine but the decoration usually lives in the status
bar, not the prompt.

**Art.** Recolor to the palette. Size ~1/4 of a pane, logo left and info right in a fetch.
Swatch strip: replace 8 plain squares with something themed (slanted blocks, rings,
ghosts, hearts, a gradient ramp). Banners: figlet/toilet font + gradient. Ornaments:
ASCII dividers, braille textures, box-drawn titled frames.

**Data panes.** btop/bottom with the theme and boxed titles; cava mirrored or gradient in
the accent; ncmpcpp/termusic with a highlighted row; tty-clock-style block digits; yazi
with image preview; fetch with dim labels and bright values, one Nerd icon per row.

**Layout.** 1-5 areas inside the window. Most reliable: one big pane (50-70%) + two small
support panes; or a 2x2 dashboard (info, music, clock, visualizer); or one centered pane
with big margins for minimal looks. One role per pane.

**Icons.** Nerd Font glyphs in prompt, status bar, file lists and fetch rows; colored per
role in the accents. Never mix icon sets.

## Desktop idea -> terminal version

| Seen on the desktop | Build it inside the terminal as |
|---|---|
| Floating pill top bar | tmux/zellij status line or WezTerm tab bar with pill tabs; WT tab row theme |
| Floating cards with gaps over wallpaper | panes with padding + titled/rounded pane frames (zellij, WezTerm) over the terminal's own background image |
| Wallpaper matching the theme | the terminal's background image + palette sampled from it |
| Conky/widgets (clock, weather, stats) | panes running tty-clock/btop/wttr.in/fetch |
| Rofi, notifications, browser startpage | skip (not terminal) |
| Window-manager focus border | pane focus border color / inactive pane dimming |

## Anti-patterns (what made the weak ones look amateur)

- A lone default fetch in a plain box; a giant empty terminal with one prompt line.
- Text at 8-9px; tiny terminal; dense walls of data with no air.
- Accents that are not in the art; 5+ saturated hues with no hero; rainbow everything.
- Busy or bright image under translucent text; opaque black box pasted over a photo.
- Default themes inside apps (stock btop, stock neofetch colors, default bash prompt).

## Moods (starting points, then sample the real art)

- **Vaporwave/synthwave:** violet-black base, pink + cyan, gradient banner, gradient cava,
  sunset grid art. Refs: souv1t, o4wfp5, vbtnrs, oeaf99.
- **Cozy/paper:** cream base, ink text, rust/sage/pencil accents, bitmap or wide mono,
  large padding. Refs: 16xincq, pjq2jd, gjigwl, 134isxl.
- **Minimal:** greyscale + one accent, one big pane, huge margins, big clock. Refs:
  otuczr, ft8iow, irur6n, tc3kd0.
- **Anime/character:** palette from the character art, image avatar in the fetch, pastel
  pills. Refs: nlm0yu, ot7thh, busuvi, 13dm9g0.
- **Hacker/dashboard:** 2x2 or bento grid, one hue (mint/amber/crimson), btop, matrix rain,
  block clock. Refs: pzs6wb, ufyxr2, 8bx48u, f6e0z3.
- **Nature/night:** muted base from the photo, art uncovered, cbonsai or visualizer as the
  living element. Refs: 130h37f, wkwhgw, qmnc4g, u30g8l.

## How to build it (checked against docs, Nov 2026)

**Windows Terminal (1.22+; machine has 1.25)** — the default when the user is on WT.
- Profile (fragment or settings.json): `colorScheme`, `font.face`/`size`,
  `font.cellHeight` (string: "1.3"), `padding` ("24, 20"), `backgroundImage` +
  `backgroundImageOpacity` (0.25-0.45) + `backgroundImageStretchMode` ("uniformToFill") +
  `backgroundImageAlignment` (put the subject away from text), `cursorShape`,
  `scrollbarState: hidden`, `unfocusedAppearance` (dim the inactive pane: the only "focus
  border" WT has), `tabColor`.
- Fragments (`{localappdata}/Microsoft/Windows Terminal/Fragments/<app>/*.json`) hold only
  profiles, schemes and actions. **Themes and `startupActions` must be merged into
  settings.json** (`tmt stage merge-json {wt-settings}`).
- Theme: tab row and tab colors from the palette (`tabRow.background`, `tab.background`,
  `tab.showCloseButton`), `window.applicationTheme`. Frame keys are preview-only: unverified.
- Panes at startup: `startupActions`, e.g. `"nt -p \"Main\" ; sp -H -s 0.28 -p \"Viz\" ; sp
  -V -s 0.34 -p \"Clock\" ; fp -t 0 ; sp -V -s 0.34 -p \"Art\" ; fp -t 0"`. Focus by pane id
  (`fp -t <n>`, creation order), not geometry. Give each pane its own profile with the same
  `tabTitle` + `suppressApplicationTitle`. `startupActions` run only when WT starts fresh.
  To preview a layout in a running WT, `wt -w new <same commands>` works, but commands sent
  to a running WT can race (splits land on the wrong pane): if a shot shows that, relaunch;
  it is not a config bug. Never close or kill WT to test: every window is one process.
- `profiles.defaults` in settings.json outrank a fragment's profile keys. When the user's
  defaults hold keys the look must change (a pixel shader, a background), put the look's
  profiles in settings.json `profiles.list` (merge by guid) and move those keys from
  defaults onto the user's own profiles.
- Images: **sixel only** (no kitty/iTerm2), drawn at 10x20 px per cell. Works through Git
  Bash (checked on 1.25). `tmt art sixel <img> <out.six> --width <px>` makes the file;
  fastfetch `"logo": {"type": "raw", "source": "<file>.six", "width": W, "height": H}`
  (W x H in cells) or `cat` it. A pane that draws an image at launch should wait ~1s for
  the startup splits, or the image is cut. Bash panes started by WT lack `/usr/bin` in
  PATH for tools like `sleep`: use `read -rt 1.2 _ <> <(:)`.
- Art generators: `tmt art banner "NEON\nSUNSET" banner.ans --stops "#a,#b,#c" --shadow "#hex" --tagline "..."` makes a pixel-font gradient banner (`cat` it from the rc); `tmt art clock clock.js --stops ... --date-color ...` writes a standalone gradient clock for a pane (`node clock.js`, scales to the pane).
- Write Nerd Font glyphs into generated files as `\uXXXX` escapes (pill caps
  ``/``, folder ``), never pasted: private-use characters get lost in
  transit and the prompt renders square.
- A bash rc that wraps the user's own rc must check how their prompt hooks run: if their
  rc drives `precmd_functions` itself, removing their prompt function also drops
  starship's hook; put `starship_precmd` first in `PROMPT_COMMAND`.
- Restyling a hand-rolled bash prompt for a new look: in the look's own rc (or a block at
  the end of ~/.bashrc), source the user's rc with its banner quieted, drop their prompt
  hook from `PROMPT_COMMAND` (`PROMPT_COMMAND=("${PROMPT_COMMAND[@]/their_fn}")`), then
  `eval "$(starship init bash)"` with the look's `STARSHIP_CONFIG`. Their rc stays
  untouched, so `tmt restore` is trivial; a leftover bracket or color from the old prompt
  in the shot means the hook still runs.
- No pane gap, border color or rounded pane frames. Glow/scanlines/vignette are possible
  with one `experimental.pixelShaderPath` HLSL shader; keep it subtle.

**WezTerm (MIT, `winget install wez.wezterm`; stable is 2024, nightly current)** — when the
look needs pill tabs, a Lua status bar, layered/gradient backgrounds or a window border.
The whole window is the design, not just the panes (checked on 20240203):
- `window_decorations = 'INTEGRATED_BUTTONS|RESIZE'` puts minimize/maximize/close in the
  tab bar; with `use_fancy_tab_bar = false`, `tab_bar_style.window_hide/_maximize/_close`
  (+ `_hover`) take `wezterm.format` text, so the buttons can be pills like the tabs.
- `format-tab-title` draws pill tabs (`` text ``); `update-status` sets left and
  right status pills (mood label, date, time); `colors.tab_bar.background` = the field color.
- `window_frame.border_*_width/_color` gives an accent border; `gui-startup` +
  `maximize()` opens it full size; `format-window-title` gives a fixed title for shots.
- `background = { { source = { File = art }, width = 'Cover', ... } }` paints the art
  behind every pane. A light, flat art field makes a light theme: dark ink text, ANSI
  remapped to dark saturated colors.
- WezTerm hot-reloads its config into open windows. Shoot a trial window with
  `tmt shot --pid <wezterm-gui pid>`.
- Paths inside wezterm.lua: `wezterm.home_dir .. '/.config/<look>/art.png'`, never a
  hard-coded absolute home path (it breaks on another machine and leaks the username).
- Stable 20240203 accepts `INTEGRATED_BUTTONS|RESIZE` with `use_fancy_tab_bar = false`;
  the `tab_bar_style.window_*` values are plain formatted text (pills, glyphs, words), and
  the frame border draws cleanly at 1-3px.

**zellij (native Windows since 0.44; 0.46 checked, `winget install Zellij.Zellij`)** — rounded,
titled pane frames and KDL layouts inside any terminal; the closest to "floating cards". Pane
bodies are transparent to the terminal's background. A `borderless=true` pane running an
idle script leaves a window onto the art (keep the hero uncovered there). Launch it from
WezTerm `default_prog = { zellij, '--config-dir', dir, '--layout', file }`; use full exe
paths in layout `command=`. Frames show `[ SCROLL: 0/n ]` once a pane has scrollback, so
redraw widgets in place. Status plugins (zjstatus) on Windows: unverified. **psmux** is a
native tmux clone if a tmux.conf exists.
- Bash started by a terminal (not a login shell) lacks `/usr/bin` on Windows: export
  `PATH="/usr/bin:/mingw64/bin:$PATH"` first in every rc and pane script.

**Life tools on Windows:** fastfetch, btop (scoop) or bottom, cava, yazi, starship or
oh-my-posh, chafa, pipes-rs, rusty-rain, genact, glow. No native cbonsai, tty-clock,
toilet, cmatrix or timg: use the alternatives or WSL. `tmt art bonsai` replaces cbonsai
(a node script in any pane, colored from the palette).
