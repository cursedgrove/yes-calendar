#!/bin/sh
# Run before every push: gives the pages a new version number.
#  - open calendars show "A new version of the calendar is ready" (they compare BUILD_ID)
#  - every css/js link gets ?v=<number>, so browsers load the new files instead of old saved copies
#  - IT's Problems list can tell old copies apart (YES_BUILD)
# Usage: ./stamp.sh            (all pages)
#        ./stamp.sh test*.html (just the test pages)
cd "$(dirname "$0")" || exit 1
S=$(TZ=America/Los_Angeles date +%Y%m%d%H%M%S)
[ $# -eq 0 ] && set -- *.html
for f in "$@"; do
  sed -i -E "s/^( *)const YES_BUILD = '[0-9]+'/\1const YES_BUILD = '${S%??}'/; s/^( *)const BUILD_ID = '[0-9]+'/\1const BUILD_ID = '$S'/; s/\.(js|css)\?v=[0-9]+/.\1?v=$S/g" "$f"
done
echo "Stamped $# page(s) with version ${S%??}"
