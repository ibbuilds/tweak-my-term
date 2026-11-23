# Fast stand-in for /etc/profile. Windows Terminal starts usr/bin/bash.exe directly
# (no git-wrapper process, no --login), which skips ~170 ms of forks in /etc/profile
# (cygpath, which, profile.d subshells, eager git completion). Login shells and
# shells started by Git's own launcher (MSYSTEM already set) keep the stock path.
export MSYSTEM=MINGW64
. /etc/msystem
export ORIGINAL_PATH=${ORIGINAL_PATH:-$PATH}
export PATH="$HOME/bin:$MINGW_PREFIX/bin:/usr/local/bin:/usr/bin:/bin:$ORIGINAL_PATH:/usr/bin/vendor_perl:/usr/bin/core_perl"
export MANPATH="$MINGW_PREFIX/local/man:$MINGW_PREFIX/share/man:/usr/local/man:/usr/share/man:/usr/man:/share/man"
export INFOPATH="$MINGW_PREFIX/local/info:$MINGW_PREFIX/share/info:/usr/local/info:/usr/share/info:/usr/info:/share/info"
export PKG_CONFIG_PATH="$MINGW_PREFIX/lib/pkgconfig:$MINGW_PREFIX/share/pkgconfig"
export ACLOCAL_PATH="$MINGW_PREFIX/share/aclocal:/usr/share/aclocal" CONFIG_SITE=/etc/config.site
export ORIGINAL_TMP=${ORIGINAL_TMP:-$TMP} ORIGINAL_TEMP=${ORIGINAL_TEMP:-$TEMP}
export TMP=${TMP//\//} TEMP=${TEMP//\//}         # same result as `cygpath -m`, no fork
[[ -d $TMPDIR ]] || export TMPDIR=$TMP
export SHELL=/usr/bin/bash HOSTNAME USER=${USER:-$USERNAME}
export LANG=${LANG:-en_US.UTF-8}
export DISPLAY=needs-to-be-defined SSH_ASKPASS=${SSH_ASKPASS:-$MINGW_PREFIX/bin/git-askpass.exe}
TITLEPREFIX=$MSYSTEM
