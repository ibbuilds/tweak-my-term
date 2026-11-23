# History: large, shared between panes, timestamped, deduplicated.

HISTFILE=~/.bash_history
HISTSIZE=100000
HISTFILESIZE=200000
HISTTIMEFORMAT='%F %T  '
HISTCONTROL=ignoreboth:erasedups     # leading space = not recorded (use it for secrets)
# Never record common noise or obvious secrets.
HISTIGNORE='ls:ll:la:lt:l:cd:cd -:pwd:clear:exit:history:reload:*--token*:*TOKEN=*:*PASSWORD=*:*SECRET=*:*API_KEY=*'
shopt -s histappend cmdhist lithist histverify
