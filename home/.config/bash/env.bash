# Environment — loaded by every bash (interactive or not). No forks here.
export USER=${USER:-$USERNAME}   # Git Bash leaves USER empty; ble.sh and tools expect it

# Machine-specific paths (toolchains, SDKs) live in local.bash, kept out of the repo.
[[ -f ~/.config/bash/local.bash ]] && . ~/.config/bash/local.bash

export EDITOR="code --wait"
export VISUAL="$EDITOR"
export GIT_EDITOR="$EDITOR"
export XDG_CONFIG_HOME="$HOME/.config"
export XDG_CACHE_HOME="$HOME/.cache"

# Pagers: less with colour, no bell, keep short output on screen.
export PAGER=less
export LESS='-R -F -i -M --mouse --wheel-lines=3 -Q'
export LESSHISTFILE=-
export BAT_CONFIG_PATH="$HOME/.config/bat/config"
export BAT_THEME=ansi                 # bat follows the terminal palette
export BAT_STYLE='numbers,changes,header-filename,grid'
export MANPAGER="sh -c 'col -bx | bat -l man -p'"
export MANROFFOPT=-c

# Drop duplicate and missing PATH entries, and /bin (the same folder as /usr/bin
# in Git Bash). Every command lookup and command-name completion walks PATH, so a
# shorter one is faster. Pure bash, no forks.
_p=; _IFS=$IFS; IFS=:
for _d in $PATH; do
  [[ -n $_d && $_d != /bin && ":$_p:" != *":$_d:"* && -d $_d ]] && _p+=${_p:+:}$_d
done
IFS=$_IFS; export PATH=$_p; unset _p _d _IFS
