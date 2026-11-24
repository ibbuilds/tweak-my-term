# Rubric: how close is the result to the reference

Shared by `agents/judge.md` and the bench. The judge compares two images that were both
masked with `tmt art mask`: the **reference** (the look being reproduced) and the **result**
(the user's real terminal windows). Everything outside the terminal windows is flat grey
`#808080` in both, so a bar, a wallpaper or a launcher never counts for or against.

Judge only what is visible. Do not give credit for intent, effort or "it would match if...".

## Scale (every element)

| score | meaning |
|---|---|
| 0 | missing, or the wrong kind of thing |
| 1 | present, clearly different |
| 2 | same idea, many differences |
| 3 | close, but a casual viewer spots the differences side by side |
| 4 | differences only on careful comparison |
| 5 | indistinguishable at a glance |

## Elements and weights

| element | weight | what is compared |
|---|---|---|
| composition | 3 | window count, positions, proportions, gaps, alignment |
| frame | 2 | border width and color, corner radius, shadow, title strips or tabs (terminal-owned only) |
| surface | 2 | window background color, opacity, blur, image |
| palette | 3 | background, foreground and accents, per window |
| type | 2 | font class (mono, pixel, nerd icons), size and density (cells per window), weight, padding |
| content | 3 | each window runs the same kind of program and reads the same (bar shapes, lists, art). Averaged per window |
| focal | 2 | the signature piece(s) named in the reference's element list (bonsai, big clock, pixel art, matrix) |
| prompt | 1 | prompt style where visible. If the reference shows no prompt, answer `na`; its weight is redistributed |
| gestalt | 3 | "Posted side by side on r/unixporn, would people call it the same rice?" |

Total weight 21 (20 without prompt). Weighted mean = sum(weight x score) / sum(weights of
the elements that are not `na`).

## Anchors per element

Use the lowest anchor that is true. Anchors are examples of the step, not an exhaustive list.

### composition
- 0: one window where the reference has several, or the reverse by 3 or more.
- 1: window count differs by 2, or the layout kind differs (grid vs floating vs single).
- 2: same count, but several windows sit in clearly different places or sizes.
- 3: same count and arrangement; proportions or gaps visibly off (a column too wide, gaps twice as big).
- 4: positions and gaps match within a few percent; only careful comparison finds a drift.
- 5: window rectangles overlay almost exactly.

### frame
- 0: reference has borders, rounded corners or title strips and the result has none of the kind (or the reverse, strongly).
- 1: frame kind differs (thick colored border vs none, title bar vs none).
- 2: same kind, but width, color or radius is clearly different.
- 3: same kind and roughly the same width and color; radius or shadow differs visibly.
- 4: width, color and radius match; only shadow or one-pixel details differ.
- 5: indistinguishable.

### surface
- 0: opaque where the reference shows a picture or glass (or the reverse), in every window.
- 1: surface kind differs in most windows (flat vs translucent vs image).
- 2: same kind, but the tint, opacity or blur is clearly off.
- 3: tint and opacity close; blur or image detail differs.
- 4: only slight differences in tint or opacity.
- 5: indistinguishable.

### palette
- 0: a different color family throughout (dark green vs light paper).
- 1: same light or dark tone, but the accents and hues are clearly different.
- 2: some accents match, backgrounds or foregrounds clearly differ.
- 3: background and main accents close; secondary colors or contrast visibly different.
- 4: all main colors match; only subtle shade differences.
- 5: indistinguishable. Use the `kit/score.js` palette dE only as a hint, never as the score.

### type
- 0: a different class of text (proportional vs mono, no glyphs where icons are central).
- 1: font class differs (pixel vs smooth mono), or the size differs by more than 40%.
- 2: same class, but size or density differs clearly (rows and columns per window).
- 3: same class and similar density; weight, padding or line height differs visibly.
- 4: size, density and padding match; only glyph shapes differ slightly.
- 5: indistinguishable.

### content
Score each window, then average. A window the reference has that the result lacks, or that
shows a different program, scores 0 for that window. **A missing or substituted window caps
this element at 2.**
- 0: empty window, an error message, or a plain shell prompt where a program should run.
- 1: a program of another kind (a log tail where a music player should be).
- 2: right kind of program, but the content reads very differently (empty list, wrong layout of the program).
- 3: same program and same structure; amounts or details differ (fewer rows, other labels).
- 4: same program and nearly the same look; only data values differ.
- 5: indistinguishable.

### focal
Judge the signature pieces listed in the element list (for example: big centered clock,
bonsai tree, pixel art, matrix rain).
- 0: the focal piece is absent.
- 1: something in its place, but of another kind.
- 2: right kind, clearly different in size, color or detail.
- 3: right kind, size and color; shape or detail visibly different.
- 4: only careful comparison finds a difference.
- 5: indistinguishable.

### prompt
- na: the reference shows no prompt.
- 0: no prompt where the reference shows one.
- 1: different style (plain `$` vs a multi-segment prompt).
- 2: same idea, many differences (segments, separators, colors).
- 3: close; icons, spacing or colors differ visibly.
- 4: only slight differences.
- 5: indistinguishable.

### gestalt
The overall impression, judged last. It may be lower than the average of the other elements,
never higher than the weakest important element makes believable.
- 0: nobody would connect the two.
- 1: same genre only (both are terminals).
- 2: someone says "similar theme, different rice".
- 3: "same idea, but I can see it is not the same setup".
- 4: "same rice, if I look closely I see differences".
- 5: "the same screenshot".

## Pass rule

A result passes when all of these hold:
- weighted mean >= **4.0**
- no element below **3**
- gestalt >= **4**
- the deterministic floors from `tmt art score`: layout IoU >= **0.70** and median palette
  CIEDE2000 <= **12**

A bench of references passes at 8 of 10 on Windows, holdout included.

If the judge gives composition >= 4 while layout IoU < 0.5, or palette >= 4 while palette
dE > 20, the result is flagged `disagree` for a human look (`kit/score.js` `disagree()`).
`verdict()` and `weighted()` in the same file do the arithmetic of this page.

## Output the judge returns

One JSON object (saved by the caller as `judge.json`):

```json
{
  "composition": { "score": 3, "evidence": "four windows, but right column is narrower", "fix": "widen right column to 40%" },
  "frame": { "score": 4, "evidence": "...", "fix": "..." },
  "w.clock": { "score": 2, "evidence": "...", "fix": "..." },
  "gestalt": { "score": 3, "evidence": "...", "fix": "..." },
  "prompt": { "score": "na", "evidence": "no prompt visible in the reference", "fix": "" },
  "top_fixes": ["most impactful fix", "second", "third"]
}
```

`evidence` and `fix` are at most 15 words each. Keys are the nine elements above plus one
entry per extra check in the reference's element list (`w.<role>` and so on), scored on the
same 0-5 scale; extra checks inform the nine elements (usually `content` and `focal`) and are
not weighted themselves. `top_fixes` has exactly three entries, most impactful first, each
one change the builder can make, never a re-statement of a score.

## Calibration

Run each case 3 times; the weighted-score standard deviation over the runs must be <= 0.4.

| case | target weighted score |
|---|---|
| the reference against itself (re-encoded and resized) | >= 4.7 |
| the reference against a default empty terminal window | <= 1.0 |
| the reference against another rice with similar content but a different style | <= 2.5 |
| the reference against earlier attempts | recorded as the baseline (expect 1.5-2.5) |

Median of 3 runs per element; if any element's runs differ by more than 1, run a 4th time.
