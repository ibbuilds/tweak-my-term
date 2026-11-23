# Aliases. Interactive only, so scripts keep the real commands.

# Listing (eza)
_eza='eza --group-directories-first --icons=auto --color=auto'
alias ls="$_eza --hyperlink=auto"
alias l="$_eza -a --hyperlink=auto"
alias ll="$_eza -la --hyperlink=auto --git --time-style=relative --no-user --header"
alias la="$_eza -la --hyperlink=auto --git --time-style=long-iso"
alias lt="$_eza --tree --hyperlink=auto --level=2 -a --git-ignore --ignore-glob='.git|node_modules'"
alias lt3="$_eza --tree --hyperlink=auto --level=3 -a --git-ignore --ignore-glob='.git|node_modules'"
unset _eza

# Viewing
alias catp='bat --paging=never'
alias grep='grep --color=auto'
alias diff='delta'

# Navigation
alias ..='cd ..'
alias ...='cd ../..'
alias ....='cd ../../..'
alias -- -='cd -'

# Git
alias g='git'
alias lg='lazygit'
alias gs='git status -sb'
alias gd='git diff'
alias gds='git diff --staged'
alias gl='git lg'
alias gsw='git switch'
alias gp='git pull --ff-only'

# Shell
alias reload='exec bash -i'
alias path='tr ":" "\n" <<<"$PATH"'
alias h='history 30'
alias e='code .'
