#!/usr/bin/env node
'use strict';
// tmt: the tweak-my-term command line. Run `tmt help`.

const fs = require('fs');
const path = require('path');
const run = require('./run');
const paths = require('./paths');

const HELP = `tmt: build a terminal look safely (stage -> plan -> approve -> apply -> verify -> measure)

Run
  tmt new [--from <run-id|last>] [--force] [--note text]
                                           start a run; --from copies that run's brief, refs, look, drafts and
                                           staged entries (next round); refuses while one is applied but unfinished
  tmt status                               where the current run is and the next step
  tmt runs                                 list runs
  tmt detect                               OS, terminals, shells, tools, fonts, configs (saved in the run)
  tmt capture                              copy the user's terminal configs (and files their rc files source) into
                                           the run, read-only, and read today's look into current.json
  tmt audit [current.json]                 keep / improve / missing for the current look (writes audit.md)

Stage (only into an open run; nothing touches the machine yet)
  tmt stage write <target> <file>          replace a whole file
  tmt stage block <target> <file>          insert/replace a managed block in an rc file
  tmt stage merge-json <target> <file>     merge keys into a JSON(C) config (Windows Terminal)
  tmt stage install <manager> <id>         winget | scoop | brew | apt | dnf | pacman | zypper | flatpak | psgallery | git
  tmt stage install auto <tool-id>         the catalog install for this OS, with a manager found here
  tmt stage font <NerdFontName>            per-user Nerd Font install (e.g. JetBrainsMono)
  tmt stage check -- <cmd> [args...]       extra check for verify
  tmt stage shell <id>                     shell to time in measure (bash, zsh, fish, powershell, pwsh, nu)
  tmt stage look <look.json>               attach the look spec (validated)
  Targets use ~ and tokens: {xdg-config} {appdata} {localappdata} {documents} {mac-app-support}
                            {wt-settings} {ps-profile} {pwsh-profile}

Gate
  tmt plan [--startup]                     diff of every file, installs, fonts; prints the plan hash
                                           (--startup: the user asked the look to replace what WT opens at start)
  tmt approve <hash>                       after the user agrees to the plan
  tmt apply [--allow-installs]             backup, install, write
  tmt verify                               each config's own checks; each must pass
  tmt measure [--before] [--runs N] [--shell id]   shell startup vs budget
  tmt restore [run-id]                     byte-for-byte undo

Design kit
  tmt art <command> ...                    palette, scheme, contrast, treat, scene, ascii, preview, mask, score, swatch (tmt art help)
  tmt inspire <query...> [--layout kind] [--has clock,...] [--complexity 4+] [--limit N] [--save n|n,n|all dir [--crop]]
                                           search 4,000+ r/unixporn rices; varied results, screenshots to review
  tmt parts port <scheme> <app> [--flavor f] [--get]   the scheme's official file for that app
  tmt parts rice <repo> [--tool t] [--get path...]     a rice's dotfiles by tool, wallpapers, license
  tmt wallpaper search <words...> [--min WxH] [--thumbs dir] | get <url|id> <out.png>
                                           real wallpapers from Wallhaven or any image link on the web
  tmt shot [--title t] [--pid n] [--delay s] screenshot a terminal window into the run
  tmt catalog list | show <id> | cap <capability> | paths
  tmt look check <look.json>

Add --json to any command for machine-readable output.`;

function parseArgs(argv) {
  const flags = {};
  const pos = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--') { pos.push('--', ...argv.slice(i + 1)); break; }
    if (a.startsWith('--')) {
      const [k, v] = a.slice(2).split('=');
      if (v !== undefined) flags[k] = v;
      else if (argv[i + 1] && !argv[i + 1].startsWith('--') && ['note', 'from', 'runs', 'shell', 'title', 'pid', 'delay', 'limit', 'os', 'out'].includes(k)) flags[k] = argv[++i];
      else flags[k] = true;
    } else pos.push(a);
  }
  return { flags, pos };
}

function out(data, json, text) {
  if (json) process.stdout.write(JSON.stringify(data, null, 2) + '\n');
  else process.stdout.write((typeof text === 'function' ? text(data) : text || JSON.stringify(data, null, 2)) + '\n');
}

function planText(p) {
  const lines = [`Plan for run ${p.id}`, ''];
  for (const f of p.files) lines.push(`  ${f.change.padEnd(9)} ${f.display}  (${f.kind})`);
  for (const i of p.installs) lines.push(`  install   ${i.command}${i.sudo ? '   (needs sudo: the user runs it)' : ''}`);
  for (const f of p.fonts) lines.push(`  font      ${f.name}${f.present ? ' (already installed, skipped)' : ' (per-user Nerd Font)'}`);
  for (const c of p.checks) lines.push(`  check     ${c.join(' ')}`);
  if (p.steps) {
    const names = { brief: 'brief.md', asked: 'Asked in brief.md (3+ "- Q: ... A: ..." lines: the user answers about layout, panes, icons, tools, speed)', references: 'References in brief.md (3+ curated examples: link + take: what you use from it) and their screenshots in refs/ (3+, read by you)', parts: 'Parts in brief.md', look: 'look.json', preview: 'preview.png (read by you)' };
    const missing = Object.keys(names).filter((k) => !p.steps[k]);
    lines.push('', `Design steps: ${Object.keys(names).map((k) => `${names[k]} ${p.steps[k] ? 'yes' : 'NO'}`).join(', ')}`);
    if (missing.length) lines.push(`Missing: ${missing.map((k) => names[k]).join(', ')}. Do those setup steps before asking for approval, or tell the user why they were skipped.`);
  }
  if (p.lookGaps && p.lookGaps.length) lines.push(`Look leaves undecided: ${p.lookGaps.join(', ')} (prompt, start banner, tool colors, pane layout, window/tab theme). Decide each in look.json and stage it, or set it to none.`);
  if (p.undecided && Object.keys(p.undecided).length) {
    lines.push('Elements undecided (look.json elements["<tool>.<element>"] = { choice, why }, or "keep" where not in restyle; see catalog/elements.json):');
    for (const [t, list] of Object.entries(p.undecided)) lines.push(`  ${t}: ${list.join(', ')}`);
  } else if (p.undecided) lines.push('Elements: every element of every detected shell and terminal is decided, each with the need it serves.');
  if (p.layoutSame) lines.push('Layout same as now: no more panes than today, no multiplexer, no drop-down. A new terminal gets a new layout from the references (panes with a job each, a dashboard, tabs, a multiplexer) unless the user asked to keep theirs; record that answer in Asked.');
  if (p.toolsMissing && p.toolsMissing.length) lines.push(`Tools not installed: ${p.toolsMissing.join(', ')}. The look uses them: \`tmt stage install auto <id>\` for each (the user approves installs with the plan), or drop them from look.json.`);
  if (p.uncovered === null) lines.push('Coverage: unknown (no detect.json in the run): run `tmt detect` so the plan can check every shell and terminal is restyled.');
  else if (p.uncovered && p.uncovered.length) lines.push(`Not restyled: ${p.uncovered.join(', ')}. A look covers the whole terminal: stage their prompt, colors and banner too, or tell the user why they are left out.`);
  else if (p.uncovered) lines.push('Coverage: every detected shell and terminal is restyled.');
  lines.push('', '--- diffs ---');
  for (const f of p.files) if (f.diff) lines.push(`=== ${f.change.toUpperCase()} ${f.display}`, f.diff);
  lines.push(`Plan hash: ${p.hash}`, `Approve with: tmt approve ${p.hash.slice(0, 12)}`);
  return lines.join('\n');
}

process.stdout.on("error", (e) => { if (e.code === "EPIPE") process.exit(0); throw e; });

async function main() {
  const { flags, pos } = parseArgs(process.argv.slice(2));
  const json = Boolean(flags.json);
  const [cmd, sub, ...rest] = pos;
  switch (cmd) {
    case undefined: case 'help': case '-h': return out(null, false, HELP);
    case 'new': {
      if (flags.from === true) throw new run.GateError('usage: tmt new --from <run-id|last>');
      const st = run.newRun({ force: Boolean(flags.force), note: flags.note || '', from: flags.from || null });
      const d = { id: st.id, dir: run.runDir(st.id), from: st.from, abandoned: st.abandoned, setAside: st.setAside, staged: { files: st.files.length, installs: st.installs.length, fonts: st.fonts.length, checks: st.checks.length } };
      return out(d, json, () => [`Run ${d.id} started${d.from ? ` from ${d.from}` : ''}.`, `Run folder: ${d.dir}`,
        d.abandoned ? `Abandoned run ${d.abandoned.id} (${d.abandoned.status}): its changes stay applied; \`tmt restore ${d.abandoned.id}\` still undoes them.` : '',
        d.setAside ? `Run ${d.setAside.id} (${d.setAside.status}) was still open and is set aside: \`tmt new --from ${d.setAside.id}\` builds on it; it was never applied, so nothing to undo.` : '',
        d.from ? `Carried over: brief, refs, look, drafts and art; staged ${d.staged.files} files, ${d.staged.installs} installs, ${d.staged.fonts} fonts, ${d.staged.checks} checks. Edit what changed (drafts under files/ in the run folder are re-read by the plan), then \`tmt plan\`.`
          : 'Next: tmt detect, then design (look.json) and stage files.'].filter(Boolean).join('\n'));
    }
    case 'status': return out(run.status(), json, (s) => (s.id ? `Run ${s.id}: ${s.status}${s.from ? ` (from ${s.from})` : ''}\nStaged: ${s.staged.files} files, ${s.staged.installs} installs, ${s.staged.fonts} fonts, ${s.staged.checks} checks\nFolder: ${s.dir}\n${s.error ? `Error: ${s.error}\n` : ''}Next: ${s.next}` : `No run. Next: ${s.next}`));
    case 'runs': return out(run.list(), json, (l) => l.map((r) => `${r.id}  ${r.status}`).join('\n') || 'no runs');
    case 'detect': {
      const d = await require('./detect').detect();
      const st = run.current();
      if (st && ['open', 'planned', 'approved'].includes(st.status)) fs.writeFileSync(path.join(run.runDir(st.id), 'detect.json'), JSON.stringify(d, null, 2) + '\n');
      return out(d, json, (x) => {
        const inst = Object.entries(x.tools).filter(([, v]) => v.installed).map(([k, v]) => `${k} ${v.version || ''}${v.onPath === false ? ` [${v.path}, not on PATH]` : ''}`.trim());
        const miss = Object.entries(x.tools).filter(([, v]) => !v.installed).map(([k]) => k);
        const terms = Object.entries(x.terminals).filter(([, v]) => v.installed).map(([k]) => k);
        return [`OS: ${x.os.name} ${x.os.distro || x.os.release} ${x.os.arch}   node ${x.node}`,
          `Package managers: ${Object.entries(x.managers).filter(([, v]) => v).map(([k]) => k).join(', ') || 'none'}`,
          `Terminals: ${terms.join(', ') || 'none detected'}`, `Installed: ${inst.join(', ') || '-'}`, `Not installed: ${miss.join(', ') || '-'}`,
          `Fonts (coding/Nerd): ${x.fonts.nerd.slice(0, 15).join(', ')}${x.fonts.nerd.length > 15 ? ` (+${x.fonts.nerd.length - 15})` : ''}`,
          `Existing configs: ${x.configs.map((c) => c.path).join(', ') || 'none'}`, ...x.notes.map((n) => `Note: ${n}`)].join('\n');
      });
    }
    case 'capture': {
      const st = run.current();
      if (!st) throw new run.GateError('start a run first: tmt new');
      const dir = path.join(run.runDir(st.id), 'captured');
      const got = require('./capture').capture(st.os, dir);
      const cur = require('../kit/current').readCurrent(dir);
      fs.writeFileSync(path.join(run.runDir(st.id), 'current.json'), JSON.stringify(cur, null, 2) + '\n');
      return out({ ...got, current: cur }, json, (d) => [
        `Captured ${d.files.length} config(s) into ${d.dir}`,
        ...d.files.map((f) => `  ${f.tool}: ${f.from}${f.sourced ? ' (sourced)' : ''}`),
        `Current look: current.json (${Object.keys(d.current.terminals).join(', ') || 'no terminal config found'}). Next: tmt audit`,
      ].join('\n'));
    }
    case 'audit': {
      // tmt audit [current.json]: judge the current look (from tmt capture) against the design rules.
      const st = run.current();
      const file = sub ? path.resolve(sub) : st ? path.join(run.runDir(st.id), 'current.json') : null;
      if (!file || !fs.existsSync(file)) throw new run.GateError('nothing to audit: run tmt capture first (or pass a current.json)');
      const A = require('../kit/audit');
      const r = A.audit(JSON.parse(fs.readFileSync(file, 'utf8')));
      const md = A.format(r);
      fs.writeFileSync(path.join(path.dirname(file), 'audit.md'), md + '\n');
      fs.writeFileSync(path.join(path.dirname(file), 'audit.json'), JSON.stringify(r, null, 2) + '\n');
      return out(r, json, () => `${md}\nSaved: ${path.join(path.dirname(file), 'audit.md')}`);
    }
    case 'stage': {
      let r;
      if (['write', 'block', 'merge-json'].includes(sub)) { if (rest.length < 2) throw new run.GateError(`usage: tmt stage ${sub} <target> <file>`); r = run.stageFile(sub, rest[0], path.resolve(rest[1])); }
      else if (sub === 'install' && rest[0] === 'auto') {
        const st = run.current();
        const osName = flags.os || (st && st.os);
        const pick = require('./installers').resolve(rest[1], osName);
        if (!pick) throw new run.GateError(`no install for ${rest[1]} on ${osName} with a package manager found here. See \`tmt catalog show ${rest[1]}\`; stage one with \`tmt stage install <manager> <id>\`.`);
        r = run.stageInstall(pick.manager, pick.id);
      }
      else if (sub === 'install') r = run.stageInstall(rest[0], rest.slice(1).join(' '));
      else if (sub === 'font') r = run.stageFont(rest[0]);
      else if (sub === 'check') { const i = pos.indexOf('--'); r = run.stageCheck(i >= 0 ? pos.slice(i + 1) : rest); }
      else if (sub === 'shell') r = run.stageShell(rest[0]);
      else if (sub === 'look') r = run.setLook(path.resolve(rest[0]));
      else throw new run.GateError('usage: tmt stage write|block|merge-json|install|font|check|shell|look ...');
      return out(run.status(), json, (s) => `Staged. ${s.staged.files} files, ${s.staged.installs} installs, ${s.staged.fonts} fonts, ${s.staged.checks} checks. Next: ${s.next}`);
    }
    case 'plan': return out(run.plan({ os: flags.os, startup: Boolean(flags.startup) }), json, planText);
    case 'approve': run.approve(sub); return out(run.status(), json, (s) => `Approved. Next: ${s.next}`);
    case 'apply': {
      const allow = Boolean(flags['allow-installs']) || String(process.env.CLAUDE_PLUGIN_OPTION_ALLOW_INSTALLS).toLowerCase() === 'true';
      const r = run.apply({ allowInstalls: allow });
      return out(r, json, (x) => `Applied run ${x.id}.\nWritten: ${x.written.join(', ') || 'nothing'}${x.fonts.length ? `\nFonts installed: ${x.fonts.join(', ')}` : ''}${(x.installed || []).length ? `\nInstalled: ${x.installed.map((i) => `${i.manager} ${i.id}${i.tool ? ` (${i.tool})` : ''}`).join(', ')}` : ''}${(x.installed || []).filter((i) => i.onPath === false).map((i) => `\nWARNING: ${i.command} is installed but not on PATH here: new shells and startup panes will not find it. Find its folder, then reference the full path or add the folder to PATH in a new run.`).join('')}\nNext: tmt verify (open a new terminal tab/window to see the look)`);
    }
    case 'verify': {
      const r = run.verify();
      out(r, json, (x) => `${x.checks.map((c) => `${c.status === 0 ? (c.skipped ? 'skip' : 'ok  ') : 'FAIL'} ${c.name}${c.skipped ? ` (${c.skipped})` : ''}${c.status !== 0 && c.output ? `\n       ${c.output.replace(/\n/g, '\n       ')}` : ''}`).join('\n')}\n${x.ok ? 'Verified. Next: tmt measure' : 'Verify FAILED. Fix in a new run or undo with tmt restore.'}`);
      return r.ok ? undefined : process.exit(1);
    }
    case 'measure': {
      const r = run.measure({ before: Boolean(flags.before), runs: Number(flags.runs) || 5, shells: flags.shell ? String(flags.shell).split(',') : undefined });
      return out(r, json, (x) => {
        const prev = Object.fromEntries((x.before || []).map((b) => [b.shell, b]));
        return `${x.results.map((m) => (m.skipped ? `${m.shell}: skipped (${m.skipped})` : `${m.shell}: ${m.medianMs} ms median (min ${m.minMs})${prev[m.shell] && prev[m.shell].medianMs ? `, before ${prev[m.shell].medianMs} ms` : ''}${m.medianMs > x.budgetMs ? '  OVER BUDGET' : ''}${m.error ? `\n  stderr: ${m.error}` : ''}`)).join('\n')}\nBudget: ${x.budgetMs} ms per shell start.${x.overBudget.length ? ' Over budget: see skills/setup/references/performance.md.' : ''}`;
      });
    }
    case 'restore': { const r = run.restore(sub); return out(r, json, (x) => `Restored run ${x.id}: ${x.restored.join(', ')}${x.changedSince.length ? `\nChanged after apply (kept a copy in the run's pre-restore folder): ${x.changedSince.join(', ')}` : ''}`); }
    case 'shot': {
      const st = run.current();
      const dir = st ? path.join(run.runDir(st.id), 'shots') : path.join(paths.stateRoot(), 'shots');
      const f = require('./shot').shot({ dir, title: flags.title || '', delay: Number(flags.delay || 0.5), pid: flags.pid || 0 });
      return out({ file: f }, json, (x) => `Screenshot: ${x.file}`);
    }
    case 'catalog': {
      const catalog = require('./catalog');
      if (sub === 'show') { const t = catalog.get(rest[0]); if (!t) throw new run.GateError(`no tool ${rest[0]}`); return out(t, true); }
      if (sub === 'cap') { const c = catalog.capabilities(); const row = c && c.capabilities[rest[0]]; return out(row || {}, json, (r) => Object.entries(r).map(([id, v]) => `${id.padEnd(22)} ${v.support.padEnd(8)} ${v.os.join(',').padEnd(20)} ${v.recipe || ''}${v.notes ? `  ${v.notes}` : ''}`).join('\n') || `no tool lists ${rest[0]}`); }
      if (sub === 'paths') return out(catalog.configPaths().map((c) => ({ tool: c.tool, path: paths.pretty(c.abs), exists: fs.existsSync(c.abs) })), json, (l) => l.map((c) => `${c.exists ? '*' : ' '} ${c.tool.padEnd(22)} ${c.path}`).join('\n'));
      return out(catalog.tools().map((t) => ({ id: t.id, category: t.category, os: Object.keys(t.os || {}).filter((k) => t.os[k].supported), verified: t.verified && t.verified.date })), json, (l) => l.map((t) => `${t.category.padEnd(13)} ${t.id.padEnd(24)} ${t.os.join(',')}`).join('\n'));
    }
    case 'look': {
      if (sub !== 'check') throw new run.GateError('usage: tmt look check <look.json>');
      const errs = require('./schema').check('look', require('./jsonc').parse(fs.readFileSync(rest[0], 'utf8')));
      out({ ok: !errs.length, errors: errs }, json, (r) => (r.ok ? 'look spec is valid' : `look spec is invalid:\n  ${r.errors.join('\n  ')}`));
      return errs.length ? process.exit(1) : undefined;
    }
    case 'art': return require('../kit/cli').art(process.argv.slice(3));
    case 'inspire': return require('../kit/cli').inspire(process.argv.slice(3));
    case 'parts': return require('../kit/parts').main(process.argv.slice(3));
    case 'wallpaper': return require('../kit/wallpaper').main(process.argv.slice(3));
    case 'hook': return undefined; // hooks call engine/hook.js directly
    default: throw new run.GateError(`unknown command "${cmd}". Run tmt help.`);
  }
}

main().catch((e) => {
  const gate = e instanceof run.GateError;
  process.stderr.write(`${gate ? 'tmt: ' : 'tmt error: '}${e.message}\n`);
  if (!gate && process.env.TMT_DEBUG) process.stderr.write(`${e.stack}\n`);
  process.exit(gate ? 2 : 1);
});
