# Completion. Readline behaviour is in ~/.inputrc.

# git completion (~30 ms to source) loads on the first <tab> after `git` or `g`.
_ec_git_lazy() {
  . /mingw64/share/git/completion/git-completion.bash || return 1
  complete -o bashdefault -o default -o nospace -F __git_wrap__git_main git g
  return 124                                     # ask bash / ble.sh to retry with it
}
complete -o bashdefault -o default -o nospace -F _ec_git_lazy git g
_eclipse_init pnpm pnpm completion bash
complete -d cd pushd rmdir
