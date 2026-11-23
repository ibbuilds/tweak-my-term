# ECLIPSE prompt — native bash, designed for Git Bash on Windows.
#
#   ╭─ ~/projects/folio   main ↑1 ↓2 +2 !3 ?1 · 4.1s · ✘ 1              node 24.15
#   ╰─❯
#
# Left: where you are and what state it is in. Right (muted): the runtimes this
# project actually uses (only when its marker files exist); dropped whenever it
# would collide with the left side. The frame ties the two lines together.
#
# Cost per prompt: zero processes outside a repo, one `git status` inside one.
# Runtime versions are cached per binary (one fork per upgrade, none per prompt).
# Also emits Windows Terminal shell integration:
#   OSC 133  prompt/command marks → ctrl+↑/↓ jumps, scrollbar marks, click-to-move-cursor
#   OSC 9;9  working directory    → splits and new tabs open in the same folder
#   OSC 0    tab title            → current folder name
# Long commands (≥15 s) ring the bell, which flashes the taskbar when WT is in the background.

# Colours as literals: every $(...) is a fork, and forks cost 10-15 ms on Windows.
_EC_RED='\[\e[38;2;224;32;30m\]'        # arterial
_EC_REDB='\[\e[1;38;2;224;32;30m\]'
_EC_BONE='\[\e[38;2;216;210;207m\]'     # bone
_EC_BONEB='\[\e[1;38;2;216;210;207m\]'
_EC_HI='\[\e[1;38;2;242;238;234m\]'
_EC_MUTED='\[\e[38;2;110;98;100m\]'
_EC_SUBTLE='\[\e[38;2;154;142;143m\]'
_EC_BRASS='\[\e[38;2;194;146;74m\]'     # brass
_EC_BRASSB='\[\e[1;38;2;194;146;74m\]'
_EC_R='\[\e[0m\]'
_EC_FRAME='\[\e[38;2;90;78;80m\]'       # ╭─ ╰─ frame joining the two prompt lines
# Nerd Font glyphs as UTF-8 byte escapes (editors and tools strip private-use characters).
_EC_ICON_BRANCH=$'\xee\x82\xa0'          # U+E0A0
_EC_ICON_PY=$'\xee\x9c\xbc'              # U+E73C

# Locate .git by walking up from $PWD (no process). Sets _ec_gitdir/_ec_common/_ec_root.
_ec_find_git() {
  local d=$PWD g
  _ec_gitdir= _ec_common= _ec_root=
  while :; do
    if [[ -d $d/.git ]]; then _ec_gitdir=$d/.git; break
    elif [[ -f $d/.git ]]; then
      read -r g <"$d/.git"; g=${g#gitdir: }
      [[ $g == /* || $g == [A-Za-z]:* ]] || g=$d/$g
      _ec_gitdir=$g; break
    fi
    [[ -z $d || $d == / ]] && return 1
    d=${d%/*}
  done
  _ec_root=${d:-/}
  _ec_common=$_ec_gitdir
  if [[ -f $_ec_gitdir/commondir ]]; then
    read -r g <"$_ec_gitdir/commondir"
    [[ $g == /* || $g == [A-Za-z]:* ]] && _ec_common=$g || _ec_common=$_ec_gitdir/$g
  fi
}

# Git segment. REPLY = coloured text, _ec_glen = its visible width.
_ec_git() {
  REPLY= _ec_glen=0
  _ec_find_git || return
  [[ $PWD == */.git || $PWD == */.git/* ]] && return

  local line head= oid= ahead=0 behind=0 st=0 md=0 un=0 cf=0 x y
  local gs=${ GIT_OPTIONAL_LOCKS=0 git --no-optional-locks status --porcelain=v2 --branch --ignore-submodules=dirty 2>/dev/null; }
  while IFS= read -r line; do
    case $line in
      '# branch.oid '*)  oid=${line#\# branch.oid } ;;
      '# branch.head '*) head=${line#\# branch.head } ;;
      '# branch.ab '*)   line=${line#\# branch.ab +}; ahead=${line%% *}; behind=${line##*-} ;;
      [12]' '*) x=${line:2:1} y=${line:3:1}
                [[ $x != . ]] && ((st++)); [[ $y != . ]] && ((md++)) ;;
      'u '*)    ((cf++)) ;;
      '? '*)    ((un++)) ;;
    esac
  done <<<"$gs"

  local out plain
  if [[ $head == '(detached)' ]]; then out="${_EC_RED}@${oid:0:7}" plain="@${oid:0:7}"
  else out="${_EC_REDB}${_EC_ICON_BRANCH} ${head}" plain="  ${head}"; fi

  local g=$_ec_gitdir s=
  if   [[ -d $g/rebase-merge ]]; then
    local n= t=; read -r n <"$g/rebase-merge/msgnum" 2>/dev/null; read -r t <"$g/rebase-merge/end" 2>/dev/null
    s="REBASE${n:+ $n/$t}"
  elif [[ -d $g/rebase-apply ]]; then s=REBASE
  elif [[ -f $g/MERGE_HEAD ]];       then s=MERGE
  elif [[ -f $g/CHERRY_PICK_HEAD ]]; then s=PICK
  elif [[ -f $g/REVERT_HEAD ]];      then s=REVERT
  elif [[ -f $g/BISECT_LOG ]];       then s=BISECT
  fi
  [[ $s ]] && out+=" ${_EC_BRASSB}${s}" plain+=" $s"

  local f=
  ((ahead))  && f+="↑$ahead "
  ((behind)) && f+="↓$behind "
  ((cf)) && f+="=$cf "
  ((st)) && f+="+$st "
  ((md)) && f+="!$md "
  ((un)) && f+="?$un "
  if [[ -s $_ec_common/logs/refs/stash ]]; then
    local -a sl; mapfile -t sl <"$_ec_common/logs/refs/stash"; f+="≡${#sl[@]} "
  fi
  [[ $f ]] && out+=" ${_EC_BRASS}${f% }" plain+=" ${f% }"
  REPLY=" $out" _ec_glen=$(( ${#plain} + 1 ))
}

# Directory segment. REPLY = coloured text, _ec_dlen = its visible width.
_ec_dir() {
  local p=$PWD home=$HOME
  [[ $p == "$home" || $p == "$home"/* ]] && p="~${p#"$home"}"
  if [[ $_ec_root ]]; then
    local r=$_ec_root; [[ $r == "$home" || $r == "$home"/* ]] && r="~${r#"$home"}"
    local base=${r%/*} name=${r##*/} sub=${p#"$r"}
    [[ $base == */*/*/* ]] && base="…/${base##*/}"
    REPLY="${_EC_MUTED}${base:+$base/}${_EC_HI}${name}${_EC_BONE}${sub}"
    _ec_dlen=$(( ${#base} + (${#base} ? 1 : 0) + ${#name} + ${#sub} ))
  else
    local IFS=/ parts; read -ra parts <<<"$p"
    if ((${#parts[@]} > 4)); then p="…/${parts[*]: -3}"; fi
    REPLY="${_EC_BONE}${p}" _ec_dlen=${#p}
  fi
}

_ec_dur() {            # ms → 4.1s · 2m05s · 1h03m
  local ms=$1 s=$(($1 / 1000))
  if ((s < 60)); then REPLY="$s.$((ms % 1000 / 100))s"
  elif ((s < 3600)); then printf -v REPLY '%dm%02ds' $((s / 60)) $((s % 60))
  else printf -v REPLY '%dh%02dm' $((s / 3600)) $((s % 3600 / 60)); fi
}

# Version of a runtime, cached in ~/.cache/eclipse/rt-<name> until its binary
# changes. Result in REPLY ("v24.15.0" / "Python 3.11.9" → 24.15 / 3.11).
_ec_rt() {             # _ec_rt <name> <binary> <args...>
  REPLY=
  hash "$2" 2>/dev/null || return 1
  local bin=${BASH_CMDS[$2]} f="$XDG_CACHE_HOME/eclipse/rt-$1" v
  if [[ ! -s $f || $bin -nt $f ]]; then
    mkdir -p "${f%/*}"
    "$bin" "${@:3}" 2>/dev/null >| "$f" || { rm -f "$f"; return 1; }
  fi
  read -r v <"$f"
  [[ $v =~ ([0-9]+)\.([0-9]+) ]] && REPLY="${BASH_REMATCH[1]}.${BASH_REMATCH[2]}"
  [[ $REPLY ]]
}

# Runtimes the current project uses, judged by marker files at PWD or the repo root.
_ec_ctx() {
  local d=${_ec_root:-$PWD} out=()
  if [[ -f $d/package.json || -f $PWD/package.json ]]; then
    if   [[ -f $d/bun.lock || -f $d/bun.lockb ]];  then _ec_rt bun bun --version && out+=("bun $REPLY")
    elif [[ -f $d/deno.json || -f $d/deno.jsonc ]]; then _ec_rt deno deno --version && out+=("deno $REPLY")
    else _ec_rt node node --version && out+=("node $REPLY"); fi
  fi
  if [[ -f $d/pyproject.toml || -f $d/requirements.txt || -f $PWD/pyproject.toml ]]; then
    _ec_rt python py --version && out+=("py $REPLY")
  fi
  [[ -f $d/Cargo.toml ]] && _ec_rt rust rustc --version && out+=("rust $REPLY")
  if [[ -f $d/pom.xml || -f $d/build.gradle || -f $d/build.gradle.kts ]]; then
    local j=${JAVA_HOME##*jdk-}; j=${j%%[!0-9]*}; [[ $j ]] && out+=("java $j")
  fi
  local IFS=$'\x1f'; REPLY="${out[*]}"; REPLY=${REPLY//$'\x1f'/ · }
}

_ec_prompt() {
  local status=$? pipe=("${PIPESTATUS[@]}")
  history -a

  # Background jobs (flush finished-job notices first; funsub = no subshell fork).
  jobs &>/dev/null
  local -a jl; mapfile -t jl <<<"${ jobs -p; }"; local njobs=0 j
  for j in "${jl[@]}"; do [[ $j ]] && ((njobs++)); done

  local meta= mlen=0 dur= ran=${_ec_t0:+1}
  if [[ $_ec_t0 ]]; then
    dur=$(( (${EPOCHREALTIME/./} - _ec_t0) / 1000 ))
    _ec_t0=            # empty, not unset: PS0 only evaluates its offset when the variable exists
    if ((dur >= 2000)); then _ec_dur "$dur"; meta+=" ${_EC_MUTED}· ${REPLY}"; ((mlen += 3 + ${#REPLY})); fi
    ((dur >= 15000)) && printf '\a'
  else
    status=0     # empty Enter: don't re-report the previous failure
  fi
  ((njobs)) && meta+=" ${_EC_BRASS}✦${njobs}" && ((mlen += 2 + ${#njobs}))
  if [[ $VIRTUAL_ENV ]]; then
    meta+=" ${_EC_SUBTLE}${_EC_ICON_PY} ${VIRTUAL_ENV##*/}"; ((mlen += 3 + ${#VIRTUAL_ENV##*/}))
  fi
  if ((status)); then
    local ps="${pipe[*]}"
    ((${#pipe[@]} > 1)) && ps=${ps// /|} || ps=$status
    local sig=
    if ((status > 128 && status < 160)); then        # killed by a signal: name it (builtin, no fork)
      sig=${ kill -l $((status - 128)) 2>/dev/null; }; sig=${sig#SIG}
    fi
    meta+=" ${_EC_MUTED}· ${_EC_REDB}✘ ${ps}${sig:+ ${_EC_MUTED}${sig}}"
    ((mlen += 5 + ${#ps} + (${#sig} ? ${#sig} + 1 : 0)))
  fi

  # git status is one process (~30 ms on Windows). An empty Enter can't have
  # changed anything, so it reuses the last result.
  if [[ $ran || $PWD != "$_ec_gpwd" || -z $_ec_gpwd ]]; then
    _ec_git; _ec_gseg=$REPLY _ec_gslen=$_ec_glen _ec_gpwd=$PWD
  else
    REPLY=$_ec_gseg _ec_glen=$_ec_gslen
  fi
  local git=$REPLY
  _ec_dir;  local dir=$REPLY
  local who= wlen=0
  if [[ $SSH_CONNECTION ]]; then
    REPLY="${USER:-$USERNAME}@${HOSTNAME%%.*}"; who="${_EC_SUBTLE}${REPLY} "; wlen=$(( ${#REPLY} + 1 ))
  fi

  # Right side: the project's runtimes (node, py, rust, java), only inside a
  # project and only when it fits beside the left side.
  local right= rtext=
  _ec_ctx; rtext=$REPLY
  local llen=$(( 3 + wlen + _ec_dlen + _ec_glen + mlen ))
  if (( ${#rtext} && COLUMNS > 0 && llen + ${#rtext} + 6 <= COLUMNS )); then
    # zero-width for readline: save cursor, jump right, draw, restore
    right="\[\e7\e[$(( COLUMNS - ${#rtext} - 1 ))G\e[38;2;110;98;100m${rtext}\e[0m\e8\]"
  fi

  local sym="${_EC_BONEB}❯"; ((status)) && sym="${_EC_REDB}❯"

  _ec_winpath
  local title=${PWD##*/}; [[ $PWD == "$HOME" ]] && title='~'

  local nl=$'\n'; [[ $_ec_first ]] || { nl=; _ec_first=1; }
  PS1="\[\e]133;D;${status}\a\e]133;A\a\e]9;9;${REPLY}\a\e]0;${title:-/}\a\]"
  PS1+="${nl}${_EC_FRAME}╭─${_EC_R} ${who}${dir}${git}${meta}${_EC_R}${right}\n${_EC_FRAME}╰─${sym}${_EC_R} \[\e]133;B\a\]"
}

PROMPT_COMMAND=(_ec_prompt)
declare -F __zoxide_hook >/dev/null && PROMPT_COMMAND+=(__zoxide_hook)   # zoxide learns dirs
# PS0 runs as a command starts: stamp the clock (no fork) and mark output start.
# _ec_t0 must stay set (empty when idle): bash skips the offset of an unset variable.
_ec_t0=
PS0='${_ec_t0:$((_ec_t0=${EPOCHREALTIME/./},0)):0}'$'\e]133;C\a'
PS2="${_EC_MUTED}∙${_EC_R} "
