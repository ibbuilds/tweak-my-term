# Design study brief (v1)

You study r/unixporn screenshots to learn **what makes a terminal setup gorgeous**, element by
element, so an agent can later build one for any request ("vaporwave", "One Piece", "cozy
paper", "hacker dashboard") on Windows, macOS or Linux. You are a senior visual designer
taking notes, not a tagger: be concrete (colors, sizes, positions, tools), never vague
("nice colors").

## Input

A batch folder with `manifest.json` (id, file, title, wm, colorscheme, tools) and the
screenshots it names. The tools list is the poster's claim; trust the picture.

## Output 1: `study.json` in the batch folder

A JSON array, one object per manifest entry, in manifest order:

```json
{
  "id": "<manifest id>",
  "focus": "terminal | mixed | other",
  "quality": 1-5,
  "mood": ["3-5 words: vaporwave, cozy, hacker, minimal, anime, nature, retro, paper ..."],
  "elements": {
    "window":     "frame, border color/width, corner radius, gaps, shadow, opacity/blur",
    "tabs":       "tab bar style/position/icons/active indicator, or none",
    "bar":        "status/top bar inside or around terminals (tmux/zellij/WT tab row/polybar): what it shows, style",
    "background": "solid/translucent/image; what the art is, where its subject sits vs where text sits, how dark",
    "font":       "family guess, feel, size relative to window, weight, line spacing",
    "palette":    "base tone hex guess, 1-3 accents hex guess, how many colors carry weight, scheme name if obvious",
    "prompt":     "lines, segments, separators, icons, colors, or not visible",
    "art":        "ASCII/ANSI/pixel art, logos, banners, images in terminal (kitty/sixel): what, size, where, colors",
    "data":       "fetch/monitors/clock/visualizer/weather/calendar/git/music/todo panes: which tool, what it shows, how it is styled",
    "layout":     "arrangement and proportions, what goes where, gaps, how many areas",
    "icons":      "Nerd Font icons in prompt/ls/file manager/tabs, other glyphs",
    "extras":     "anything else that adds life or polish (cursor, borders, separators, notifications, transparency tricks)"
  },
  "whyItWorks": "1-2 sentences: the design principles that make it look good (or what spoils it)",
  "build": "how to reproduce the terminal part with free tools on Windows Terminal / WezTerm / kitty: concrete tools and settings"
}
```

Use `""` for an element that is not visible. For `focus: "other"` (no real terminal), fill
only id, focus, quality and whyItWorks. `quality` judges the **terminal part**: 5 = would
impress anyone, 3 = clean but ordinary, 1 = messy or unreadable.

## Output 2: `patterns.md` in the batch folder (max 60 lines)

What you learned across the batch, as reusable rules an agent can apply:
- recurring patterns per element (what the best ones do with tabs, bars, prompts, art, data
  panes, layout, backgrounds, fonts, palettes), with the ids that show them;
- the 3-5 best terminals in the batch and the single idea worth stealing from each;
- anti-patterns (what makes the weaker ones look amateur);
- what transfers to Windows Terminal and what needs another terminal or tool.

## How to look

Open every image with the Read tool and look carefully before writing. Screenshots are whole
desktops: judge the terminal windows and what directly frames them (gaps, bars, wallpaper
behind translucent windows). Ignore browsers and GUI apps except as context.
