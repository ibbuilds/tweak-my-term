# Eclipse palette for CLI tools. Same values as the Windows Terminal scheme.
#   bg #0B0909  surface #1C0B0D  line #2A1F20  muted #6E6264  subtle #9A8E8F
#   fg #D8D2CF  bright #F2EEEA   blood #B3141B arterial #E0201E  oxblood #5C0A0D
#   brass #C2924A  moss #7F9172  steel #5E7186/#8597AD  verdigris #6A8C8A  iron-violet #7E6A8F

# ls / completion / fd colours: dirs arterial red, links verdigris, exec brass.
export LS_COLORS='rs=0:di=1;38;2;224;32;30:ln=38;2;146;176;173:mh=0:pi=38;2;194;146;74:so=38;2;194;146;74:do=38;2;194;146;74:bd=38;2;194;146;74:cd=38;2;194;146;74:or=4;38;2;224;32;30:mi=4;38;2;224;32;30:su=1;38;2;242;238;234;48;2;92;10;13:sg=1;38;2;242;238;234;48;2;92;10;13:ca=0:tw=1;38;2;224;32;30:ow=1;38;2;224;32;30:st=1;38;2;224;32;30:ex=1;38;2;221;178;110:*.zip=38;2;163;145;179:*.7z=38;2;163;145;179:*.tar=38;2;163;145;179:*.gz=38;2;163;145;179:*.tgz=38;2;163;145;179:*.rar=38;2;163;145;179:*.jar=38;2;163;145;179:*.png=38;2;133;151;173:*.jpg=38;2;133;151;173:*.jpeg=38;2;133;151;173:*.gif=38;2;133;151;173:*.svg=38;2;133;151;173:*.webp=38;2;133;151;173:*.mp4=38;2;133;151;173:*.mp3=38;2;133;151;173:*.pdf=38;2;133;151;173:*.md=38;2;242;238;234:*.lock=38;2;110;98;100:*.log=38;2;110;98;100:*~=38;2;110;98;100:*.bak=38;2;110;98;100'

# eza: metadata stays quiet so names carry the hierarchy.
export EZA_COLORS='ur=38;2;154;142;143:uw=38;2;179;20;27:ux=38;2;194;146;74:ue=38;2;194;146;74:gr=38;2;110;98;100:gw=38;2;110;98;100:gx=38;2;110;98;100:tr=38;2;110;98;100:tw=38;2;110;98;100:tx=38;2;110;98;100:sn=38;2;216;210;207:sb=38;2;110;98;100:df=38;2;216;210;207:ds=38;2;110;98;100:uu=38;2;110;98;100:uR=38;2;224;32;30:un=38;2;194;146;74:gu=38;2;110;98;100:da=38;2;110;98;100:hd=4;38;2;154;142;143:ga=38;2;127;145;114:gm=38;2;194;146;74:gd=38;2;224;32;30:gv=38;2;133;151;173:gt=38;2;126;106;143:gi=38;2;62;52;54:Gm=38;2;224;32;30:Go=38;2;194;146;74:Gc=38;2;127;145;114:Gd=38;2;224;32;30:xx=38;2;62;52;54:lp=38;2;146;176;173:bO=38;2;110;98;100'

export GREP_COLORS='mt=1;38;2;224;32;30:fn=38;2;154;142;143:ln=38;2;110;98;100:se=38;2;62;52;54'

# fzf: transparent background so the artwork shows through; sharp, brutal edges.
export FZF_DEFAULT_OPTS="
  --height=55% --layout=reverse --border=sharp --margin=0,1 --info=inline-right
  --prompt='❯ ' --pointer='▌' --marker='┃' --separator='─' --scrollbar='│'
  --highlight-line --cycle --ansi
  --color=bg:-1,bg+:#1C0B0D,gutter:-1,fg:#9A8E8F,fg+:#F2EEEA:bold
  --color=hl:#E0201E:bold,hl+:#FF3B2F:bold,query:#F2EEEA,prompt:#E0201E
  --color=pointer:#E0201E,marker:#C2924A,spinner:#B3141B,info:#6E6264
  --color=border:#3A1214,label:#9A8E8F,header:#6E6264,separator:#2A1F20
  --color=scrollbar:#5C0A0D,preview-border:#2A1F20,preview-label:#9A8E8F
  --bind='ctrl-/:toggle-preview,ctrl-u:preview-half-page-up,ctrl-d:preview-half-page-down'"
