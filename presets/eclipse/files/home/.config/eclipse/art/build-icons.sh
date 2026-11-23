#!/usr/bin/env bash
# Regenerates the profile icons (icon-*.png) from icons.js. Needs node + ffmpeg.
cd "$(dirname "$0")" || exit 1
for n in powershell cmd devcmd devps; do
  node icons.js "$n" > "/tmp/eclipse-icon-$n.pam" && ffmpeg -v error -y -i "/tmp/eclipse-icon-$n.pam" "icon-$n.png" && rm "/tmp/eclipse-icon-$n.pam" || exit 1
done
