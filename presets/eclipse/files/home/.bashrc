# ~/.bashrc — Eclipse shell (Git Bash · Windows Terminal)
# Modules live in ~/.config/bash. Init scripts of external tools are cached
# in ~/.cache/eclipse and rebuilt automatically when a binary is updated.

# Windows Terminal starts usr/bin/bash.exe without --login: a fast /etc/profile stand-in.
[[ -z $MSYSTEM ]] && ! shopt -q login_shell && . ~/.config/bash/profile.bash

. ~/.config/bash/env.bash            # PATH, toolchain, tool defaults (all shells)

[[ $- == *i* ]] || return            # everything below is interactive-only

# New tabs and windows open on the dossier, drawn first so the tab shows content
# right away. Splits (small panes), nested shells,
# editors' terminals and ECLIPSE_QUIET=1 stay quiet.
if [[ $WT_SESSION && $SHLVL -le 1 && -z $ECLIPSE_QUIET && $TERM_PROGRAM != vscode ]] \
   && ((${LINES:-0} >= 26 && ${COLUMNS:-0} >= 100)); then
  fastfetch -c ~/.config/eclipse/dossier.jsonc; echo
fi

# Plain readline, no line-editor plugin: keystrokes cost nothing, as in cmd.
# (ble.sh adds hints and colours but costs 24-60 ms per keystroke on Windows.)
for _m in shell history theme completion tools aliases functions prompt; do
  . ~/.config/bash/$_m.bash
done
unset _m
