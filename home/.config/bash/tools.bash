# fzf (Ctrl-T files · Ctrl-R history · Alt-C dirs · **<Tab> anywhere) and zoxide.

_fd_excl='--exclude .git --exclude node_modules --exclude target --exclude dist --exclude .next --exclude .venv'
export FZF_DEFAULT_COMMAND="fd --type f --hidden --follow $_fd_excl"
export FZF_CTRL_T_COMMAND="fd --hidden --follow $_fd_excl"
export FZF_ALT_C_COMMAND="fd --type d --hidden --follow $_fd_excl"
unset _fd_excl

export FZF_CTRL_T_OPTS="
  --border-label=' files ' --preview-window='right,60%,border-left'
  --preview='[[ -d {} ]] && eza --tree --level=2 --color=always --icons=always {} || bat --color=always --style=numbers --line-range=:300 {}'"
export FZF_ALT_C_OPTS="
  --border-label=' cd ' --preview-window='right,50%,border-left'
  --preview='eza --tree --level=2 --color=always --icons=always {}'"
export FZF_CTRL_R_OPTS="
  --border-label=' history ' --preview='echo {2..}' --preview-window='down,3,wrap,hidden'
  --bind='ctrl-y:execute-silent(echo -n {2..} | clip.exe)+abort'
  --header='ctrl-y copy · ctrl-/ preview'"
_fzf_compgen_path() { fd --hidden --follow --exclude .git --exclude node_modules . "$1"; }
_fzf_compgen_dir()  { fd --type d --hidden --follow --exclude .git --exclude node_modules . "$1"; }

# With ble.sh, fzf loads through ble's own integration on the first idle moment
# after the prompt appears (saves ~300 ms per new tab; keys work the same).
# fzf's script is cached and split into the two files ble expects.
_ec_fzf_ble() {
  hash fzf 2>/dev/null || return 1
  local bin=${BASH_CMDS[fzf]} src=$XDG_CACHE_HOME/eclipse/fzf.bash d=$XDG_CACHE_HOME/eclipse/fzf-shell
  if [[ ! -s $src || $bin -nt $src || ~/.config/bash/shell.bash -nt $src ]]; then
    mkdir -p "${src%/*}"
    "$bin" --bash >| "$src" 2>/dev/null || return 1
    _eclipse_patch_fzf "$src"
  fi
  if [[ ! -s $d/completion.bash || $src -nt $d/completion.bash ]]; then
    mkdir -p "$d"
    sed -n '/^### key-bindings.bash ###$/,/^### end: key-bindings.bash ###$/p' "$src" >| "$d/key-bindings.bash"
    sed -n '/^### completion.bash ###$/,/^### end: completion.bash ###$/p' "$src" >| "$d/completion.bash"
  fi
  _ble_contrib_fzf_base=$d
}
if [[ ${BLE_VERSION-} ]] && _ec_fzf_ble; then
  ble-import -d integration/fzf-completion
  ble-import -d integration/fzf-key-bindings
else
  _eclipse_init fzf fzf --bash
fi
_eclipse_init zoxide zoxide init bash     # z <partial>, zi = interactive
