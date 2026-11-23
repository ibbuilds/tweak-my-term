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

_eclipse_init fzf fzf --bash               # Ctrl-T, Ctrl-R, Alt-C, **<Tab>
_eclipse_init zoxide zoxide init bash     # z <partial>, zi = interactive
