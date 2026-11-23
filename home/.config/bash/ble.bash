# ble.sh — zsh-style line editor for bash: inline history suggestions (→ / End
# accepts, Ctrl-→ accepts a word), live syntax highlighting, menu completion.
# Loaded --noattach from ~/.bashrc and attached as the very last step.
# Disable for one shell with ECLIPSE_NOBLE=1.

# Inline suggestions come from history only, with no delay. Suggestions built from
# completion (command names, files) scan every PATH folder: ~140 ms per keystroke on
# Windows, during which bash cannot read input, so typing stalls. Tab still completes.
bleopt complete_auto_delay=1
bleopt complete_auto_complete_opts=syntax-disabled
bleopt complete_menu_style=align-nowrap
bleopt highlight_timeout_sync=50 highlight_timeout_async=2000
bleopt exec_errexit_mark=               # our prompt already shows exit status
bleopt exec_elapsed_mark=               # ...and duration
bleopt edit_abell= edit_vbell=          # no bell flashes
bleopt prompt_ruler=
bleopt filename_ls_colors="$LS_COLORS"

# ECLIPSE palette: bone text, blood red for keywords/errors, muted greys for the rest.
# One ble-face call for all faces (each call has a fixed cost on Windows).
ble-face \
  auto_complete=fg='#5A4E50' \
  syntax_default=fg='#D8D2CF' \
  syntax_command=fg='#F2EEEA',bold \
  command_builtin=fg='#F2EEEA',bold \
  command_alias=fg='#F2EEEA',bold \
  command_function=fg='#F2EEEA',bold \
  command_file=fg='#F2EEEA',bold \
  command_keyword=fg='#E0201E' \
  command_jobs=fg='#C2924A' \
  command_directory=fg='#8597AD',underline \
  syntax_error=fg='#F2EEEA',bg='#5C0A0D' \
  syntax_quoted=fg='#7F9172' \
  syntax_quotation=fg='#7F9172' \
  syntax_expr=fg='#C2924A' \
  syntax_param_expansion=fg='#C2924A' \
  syntax_varname=fg='#C2924A' \
  syntax_delimiter=fg='#6E6264' \
  syntax_history_expansion=fg='#A391B3' \
  syntax_brace=fg='#9A8E8F' \
  syntax_tilde=fg='#8597AD' \
  syntax_glob=fg='#C2924A' \
  syntax_comment=fg='#6E6264',italic \
  argument_option=fg='#B8AFAC' \
  filename_directory=fg='#8597AD',underline \
  filename_executable=fg='#7F9172',underline \
  filename_other=underline \
  varname_unset=fg='#6E6264' \
  region=bg='#4D1216' \
  region_target=bg='#5C0A0D' \
  region_match=bg='#5C0A0D' \
  region_insert=fg='#9A8E8F' \
  disabled=fg='#4A3E40' \
  overwrite_mode=fg='#0B0909',bg='#E0201E' \
  menu_filter_input=fg='#F2EEEA',bg='#5C0A0D' \
  menu_filter_fixed=bold \
  vbell=reverse \
  vbell_erase=bg='#1C0C0E' \
  menu_complete_selected=fg='#F2EEEA',bg='#4D1216',bold \
  menu_complete_match=fg='#E0201E',bold \
  menu_desc_default=fg='#6E6264'

# Right prompt: project runtimes (set by _ec_prompt in prompt.bash).
bleopt prompt_rps1='\[\e[38;2;110;98;100m\]${_EC_RTEXT}\[\e[0m\]'


# Transient prompt (powerlevel10k style): once a command runs, its two-line
# prompt collapses to a single ❯, so scrollback is just commands and output.
bleopt prompt_ps1_final='\[\e[38;2;224;32;30m\]❯\[\e[0m\] '
bleopt prompt_rps1_final=

# Tab title while a command runs: "npm · my-app". The prompt puts the
# folder name back when it returns.
_ec_title_cmd() {
  local c=${1#"${1%%[![:space:]]*}"}; c=${c%%[[:space:]]*}; c=${c##*/}
  printf '\e]0;%s · %s\a' "${c:-sh}" "${PWD##*/}" >/dev/tty
}
blehook PREEXEC!=_ec_title_cmd
