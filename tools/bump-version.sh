#!/bin/sh
# 캐시 버스팅 버전(?v=...)을 index.html · game.js 에서 한 번에 올린다.
#   사용: tools/bump-version.sh            (오늘 날짜 + 다음 알파벳 자동)
#         tools/bump-version.sh 20261217a  (직접 지정)
set -e
cd "$(dirname "$0")/.."
cur=$(grep -o 'game.js?v=[0-9a-z]*' index.html | head -1 | sed 's/.*v=//')
[ -n "$cur" ] || { echo "현재 버전을 찾지 못했어요"; exit 1; }
if [ -n "$1" ]; then
  new="$1"
else
  today=$(date +%Y%m%d)
  case "$cur" in
    "$today"*) last=$(printf '%s' "$cur" | sed "s/^$today//"); next=$(printf '%s' "$last" | tr 'a-y' 'b-z') ; new="$today$next" ;;
    *) new="${today}a" ;;
  esac
fi
sed -i.bak "s/v=$cur/v=$new/g" index.html game.js && rm -f index.html.bak game.js.bak
echo "v=$cur → v=$new"
