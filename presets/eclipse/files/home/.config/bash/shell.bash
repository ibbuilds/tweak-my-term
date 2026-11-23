# Shell behaviour.

shopt -s autocd cdspell dirspell        # type a dir to enter it; fix small typos
shopt -s globstar extglob nocaseglob    # **, extended globs, Windows-friendly matching
shopt -s checkwinsize no_empty_cmd_completion

# Cache helper: source a tool's init script, regenerating it only when the
# binary is newer than the cache. Saves ~400 ms of process spawns per shell.
#   _eclipse_init <name> <binary> <args...>
_eclipse_init() {
  local name=$1 bin
  hash "$2" 2>/dev/null || return 1     # hash lookup instead of a $(type -P) fork
  bin=${BASH_CMDS[$2]}
  local f="$XDG_CACHE_HOME/eclipse/$name.bash"
  if [[ ! -s $f || $bin -nt $f || ~/.config/bash/shell.bash -nt $f ]]; then
    mkdir -p "${f%/*}"
    "$bin" "${@:3}" >| "$f" 2>/dev/null || { rm -f "$f"; return 1; }
    declare -F "_eclipse_patch_$name" >/dev/null && "_eclipse_patch_$name" "$f"
  fi
  . "$f"
}

# $PWD as a Windows path, without spawning cygpath for the common /x/... case.
# Used by the prompt (OSC 9;9) and by zoxide. Result in $REPLY.
_ec_winpath() {
  if [[ $PWD =~ ^/([a-zA-Z])(/.*)?$ ]]; then
    REPLY="${BASH_REMATCH[1]^}:${BASH_REMATCH[2]:-/}"
  else
    [[ $_ec_lastpwd != "$PWD" ]] && _ec_msys=$(cygpath -m "$PWD") _ec_lastpwd=$PWD
    REPLY=$_ec_msys
  fi
  REPLY=${REPLY//\//\\}
}

# zoxide 0.10.0 generates `cygpath -w "\builtin pwd -L"` on Windows (a literal
# string, so every `add` fails) and would spawn cygpath on every prompt anyway.
_eclipse_patch_zoxide() {
  sed -i -e 's#^    \\command cygpath -w "\\builtin pwd -L"$#    _ec_winpath; \\builtin printf "%s\\n" "$REPLY"#' \
         -e 's#^    pwd_tmp="\$(__zoxide_pwd)"$#    _ec_winpath; pwd_tmp=$REPLY#' \
         -e 's#^            \\command zoxide add -- "\${__zoxide_oldpwd}"$#            (\\command zoxide add -- "${__zoxide_oldpwd}" \&)#' "$1"   # async add: ~50 ms off every cd
}

# fzf probes `complete` through two greps (~45 ms) to avoid clobbering another
# default completion; this setup has none, so register it directly.
_eclipse_patch_fzf() {
  sed -i -e '/^complete | command grep -q __fzf_default_completion ||$/d' \
         -e '/^  complete | command grep -- .-D\$. | command grep -qv _comp_complete_load ||$/d' "$1"
}
EXECIGNORE='*.dll:*.DLL:*.mui:*.sys:*.cpl'   # Windows libraries on PATH are not commands
