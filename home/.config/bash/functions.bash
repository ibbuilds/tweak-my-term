# Interactive functions. Each one earns its place in daily use.

mkcd() { mkdir -p -- "$1" && cd -- "$1"; }

# fe [query] — fuzzy-pick files, open in VS Code.
fe() {
  local files; mapfile -t files < <(fzf --multi --query="$*" --border-label=' edit ' \
    --preview='bat --color=always --style=numbers --line-range=:300 {}' --preview-window='right,60%,border-left')
  ((${#files[@]})) && code "${files[@]}"
}

# rgf [pattern] — live ripgrep; Enter opens the hit in VS Code at that line.
rgf() {
  local rg='rg --column --line-number --no-heading --color=always --smart-case'
  fzf --disabled --query="$*" --border-label=' ripgrep ' --delimiter=: \
    --bind="start:reload:$rg {q} || true" --bind="change:reload:sleep 0.08; $rg {q} || true" \
    --preview='bat --color=always --highlight-line={2} {1}' \
    --preview-window='right,60%,border-left,+{2}+3/3' \
    --bind='enter:become(code --goto {1}:{2}:{3})'
}

# gb — fuzzy git branch switcher (local + remote), log preview.
gb() {
  local b
  b=$(git for-each-ref --sort=-committerdate --format='%(refname:short)' refs/heads refs/remotes 2>/dev/null |
      grep -v '/HEAD$' | fzf --border-label=' branch ' \
      --preview='git log --oneline --graph --color=always -n 40 {}' --preview-window='right,60%,border-left') || return
  git switch "${b#origin/}" 2>/dev/null || git switch --track "$b"
}

# glog — browse commits; Enter shows the full diff in delta, ctrl-y copies the hash.
glog() {
  git log --graph --color=always --format='%C(#E0201E)%h%C(reset) %C(#D8D2CF)%s%C(reset) %C(#6E6264)%cr · %an%C(auto)%d' "$@" |
  fzf --no-sort --tiebreak=index --border-label=' log ' \
    --preview='h=$(grep -o "[a-f0-9]\{7,\}" <<<{} | head -1); [ -n "$h" ] && git show --color=always $h | delta' \
    --preview-window='right,60%,border-left' \
    --bind='enter:execute(h=$(grep -o "[a-f0-9]\{7,\}" <<<{} | head -1); git show $h | delta --paging=always)' \
    --bind='ctrl-y:execute-silent(grep -o "[a-f0-9]\{7,\}" <<<{} | head -1 | tr -d "\n" | clip.exe)+abort'
}

# fkill — pick Windows processes to stop.
fkill() {
  local pids
  pids=$(tasklist //fo csv //nh | fzf --multi --border-label=' kill ' --header='tab to mark · enter to kill' |
         awk -F'","' '{print $2}') || return
  for p in $pids; do taskkill //PID "$p" //F; done
}

# keys — cheat sheet for this setup.
keys() {
  local r=$'\e[38;2;224;32;30m' m=$'\e[38;2;110;98;100m' f=$'\e[38;2;216;210;207m' x=$'\e[0m'
  cat <<EOF

 ${r}▌ ECLIPSE${x}  ${m}keys & commands${x}

 ${r}TERMINAL${x}                                 ${r}SHELL${x}
 ${f}alt+shift+d${x}   ${m}split (auto, same dir)${x}     ${f}ctrl+r${x}     ${m}fuzzy history${x}
 ${f}alt+shift+=/-${x} ${m}split right / down${x}         ${f}ctrl+t${x}     ${m}fuzzy file → command line${x}
 ${f}alt+arrows${x}    ${m}move between panes${x}         ${f}alt+c${x}      ${m}fuzzy cd${x}
 ${f}alt+z${x}         ${m}zoom pane${x}                  ${f}**<tab>${x}    ${m}fuzzy complete any path${x}
 ${f}ctrl+↑ / ↓${x}    ${m}jump to prev/next command${x}  ${f}↑ / ↓${x}      ${m}history by prefix${x}
 ${f}ctrl+shift+f${x}  ${m}search buffer${x}              ${f}z foo${x}      ${m}jump to frecent dir · zi${x}
 ${f}ctrl+shift+p${x}  ${m}command palette${x}            ${f}dir name${x}   ${m}cd without typing cd${x}
 ${f}ctrl+shift+k${x}  ${m}clear scrollback${x}
 ${f}ctrl+shift+o${x}  ${m}select last output${x}
 ${f}ctrl+shift+u${x}  ${m}select last command${x}
 ${f}ctrl+alt+b${x}    ${m}type into all panes${x}
 ${f}ctrl+shift+g${x}  ${m}run lazygit${x}
 ${f}win+\`${x}         ${m}quake drop-down${x}            ${r}TOOLS${x}
 ${f}ctrl+shift+m${x}  ${m}keyboard selection${x}         ${f}fe${x} ${m}edit · ${f}rgf${x} ${m}live grep · ${f}gb${x} ${m}branches${x}
 ${f}ctrl+click${x}    ${m}open link${x}                  ${f}glog${x} ${m}commits · ${f}lg${x} ${m}lazygit · ${f}fkill${x}
                                          ${f}ll lt la${x} ${m}lists${x}
                                          ${f}port 3000${x} ${m}who holds a port · ${f}-k${x} ${m}free it${x}
EOF
}

# System + session dossier (fastfetch, ~60 ms). Shown on new tabs, or on demand.
dossier() { fastfetch -c "$HOME/.config/eclipse/dossier.jsonc" "$@"; echo; }

# Who is listening on a port: `port 3000` · free it: `port 3000 -k`
port() {
  [[ $1 =~ ^[0-9]+$ ]] || { echo "usage: port <number> [-k]"; return 2; }
  local pids pid
  pids=$(netstat -ano | awk -v p=":$1" '$1 ~ /^TCP/ && $4 == "LISTENING" && substr($2, length($2) - length(p) + 1) == p { print $5 }' | sort -u)
  [[ $pids ]] || { echo "nothing listening on :$1"; return 1; }
  for pid in $pids; do
    printf ':%s  %s  pid %s\n' "$1" "$(tasklist //FI "PID eq $pid" //FO CSV //NH | cut -d, -f1 | tr -d '"\r')" "$pid"
    if [[ $2 == -k ]]; then taskkill //PID "$pid" //F >/dev/null && echo "  killed $pid"; fi
  done
}
