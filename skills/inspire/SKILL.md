---
name: inspire
description: Find terminal looks that match what the user asks for - searches 4,000+ r/unixporn rices (screenshots + dotfiles repos), looks at each screenshot, judges the terminal window inside it, and shows a varied shortlist (different layouts, compositions and palettes). Use when the user wants terminal or dotfiles inspiration, ideas, examples, "show me options", or doesn't know what look they want.
argument-hint: "[mood, scheme, terminal or tool words]"
---

# Inspiration

Query: $ARGUMENTS

Inspiration is the reference for what a great terminal looks like. Metadata (scheme name,
WM, tools) can't tell you that; the screenshots can. So you search, then you look.

1. `tmt detect` (skip if already done this session) to know the OS, terminal and shells.
2. Turn the request into searches. Style (how it looks) and layout (how it is arranged)
   are separate axes; search each one the user cares about. Style: the user's words plus
   what they imply (mood, scheme, terminal, "transparent over wallpaper"). Layout:
   `--layout tiling|floating|panes|dashboard|scrolling` (inferred from WM and tools, so
   confirm it on the screenshot; see ../setup/references/layout.md). Run 2-3 searches;
   results are varied by design (no repeated scheme, WM or author).
   `tmt inspire <words> --os <os> --limit 12 --json`. Words like complex, busy, dashboard,
   minimal and clock, monitor, visualizer match what screenshots show; `--complexity 4+`
   and `--has monitor,clock` filter by it. For a fresh draw instead of the most
   upvoted: `--sort random --seed <n>`; for current styles: `--sort new`.
   `tmt inspire --facets` shows which schemes and terminals exist.
3. **Look at the screenshots.** `tmt inspire <same words> --limit 12 --save all <run>/inspire/ --crop`
   downloads them (local reference only). Results marked `seen:` were looked at before:
   their terminals are cut out (`rice-<id>-t1.png`...), so judge those crops. For the
   others, open each image and find the terminal window(s). Results marked `study: n/5`
   were judged in the design study: the score rates the terminal part, `build:` says how
   to rebuild it with free tools, and the full per-element notes are in
   `catalog/inspiration/design-study.json`. Prefer 5/5 references. Most screenshots are whole desktops: bars, docks, wallpaper, browsers, music
   widgets. Judge only what lives inside the terminal window, plus how the window sits on
   the screen if the user wants that too. Judge layout examples on arrangement only and
   style examples on look only. Skip shots where the terminal is tiny, hidden, or not the
   point. For each one you keep, note:
   - layout: single window, splits/panes, tabs, multiplexer, how much empty space;
   - composition: where the image/art sits vs where text goes, padding, alignment;
   - palette: background tone, accent, how many colors carry weight;
   - type: font feel, size, line height;
   - prompt: lines, segments, symbols; and what else is on screen (fetch, TUI apps);
   - what makes it look good (or not) in one honest line.
   Read [../setup/references/design.md](../setup/references/design.md) for what to judge.
4. Show 3-6 candidates that differ from each other (layout, composition, palette), each
   matching the request: title, screenshot link, the notes above in two lines, and what
   transfers to the user's OS. Colors, font, prompt, padding, background art, fetch and
   TUI themes transfer anywhere; tiling WM layout, bars and compositor blur don't (on
   Windows/macOS say what the closest equivalent is).
5. When the user picks one (or mixes two), continue with the `setup` skill. To use the
   terminal from a screenshot as the anchor, cut it out first:
   `tmt art treat <run>/inspire/rice-<id>.png <run>/anchor.png --crop X,Y,W,H`.

For deep research (reading dotfiles repos too), delegate to the `inspiration-scout`
subagent so screenshots and repo files stay out of your context.

Screenshots are linked in answers and never rehosted or committed. Data: awesome-dotfiles
(r/unixporn), the same set as dotfiles.lol.
