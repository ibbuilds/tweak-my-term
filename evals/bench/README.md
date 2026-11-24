# Benchmark results

`results.jsonl` is the committed track record of the reference benchmark
(`catalog/bench/bench.json`, scoring in `skills/setup/references/rubric.md`). Facts only: no
screenshots, no paths, no personal data. Screenshots of a run live outside the repo
(`~/.tweak-my-term/bench/<date>/<ref>/`).

The file is JSON Lines: one record per line, appended, never edited. It has no header line.
An empty file means nothing has been judged yet.

One record per judged shot:

```json
{"date":"2026-11-24","tmt_commit":"a1b2c3d","mode":"manual","ref":"pzs6wb","split":"dev","os":"windows","terminal":"wezterm","iteration":1,"scores":{"composition":2,"frame":1,"surface":2,"palette":3,"type":2,"content":2,"focal":1,"prompt":"na","gestalt":2},"weighted":2.0,"pass":false,"metrics":{"iou":0.41,"dE":14.2,"bgdE":6.1,"ssim":0.52},"judge":{"model":"<model id>","runs":3,"spread":0.4},"cost":{"tokens":18000,"seconds":95}}
```

| key | meaning |
|---|---|
| `date` | ISO date of the judging |
| `tmt_commit` | short commit hash of the tweak-my-term checkout that built the shot (`dirty` appended if uncommitted changes) |
| `mode` | `manual` (a session), `compiler` (stored refspec, no builder agent) or `blind` (sealed builder run) |
| `ref` | id from `catalog/bench/bench.json`, or a free label for a calibration case (for example `pzs6wb-vs-o7p1ff`) |
| `split` | `dev`, `holdout`, or `other` for calibration cases |
| `os` | `windows`, `macos` or `linux` |
| `terminal` | terminal the shot was made in (`wezterm`, `wt`, ...) |
| `iteration` | 1-based count of builder iterations on this ref in this run (1 for a single shot) |
| `scores` | per element 0-5 (median of the judge runs); `"na"` for an element that does not apply (prompt) |
| `weighted` | weighted mean of the applicable elements (`weighted()` in `kit/score.js`) |
| `pass` | the pass rule of the rubric, including the metric floors (`verdict()` in `kit/score.js`) |
| `metrics` | from `tmt art score --json`: `iou` (layout, or null without rects), `dE` (palette, CIEDE2000), `bgdE` (background), `ssim` |
| `judge` | `model` id used, `runs` made, `spread` the largest max-min over elements across runs |
| `cost` | `tokens` (judge plus builder, if any) and wall `seconds` |

Optional keys: `disagree` (list of elements where the judge and the metrics contradict, from
`disagree()` in `kit/score.js`) and `note` (one line).
