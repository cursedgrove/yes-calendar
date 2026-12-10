#!/bin/sh
# Run before every push: gives each page a new version number, so open calendars
# show "A new version of the calendar is ready" and IT's Problems list can tell old copies apart.
# Usage: ./stamp.sh            (all pages)
#        ./stamp.sh test*.html (just the test pages)
cd "$(dirname "$0")" || exit 1
S=$(TZ=America/Los_Angeles date +%Y%m%d%H%M%S)
[ $# -eq 0 ] && set -- *.html
for f in "$@"; do
  sed -i -E "s/^const YES_BUILD = '[0-9]+'/const YES_BUILD = '${S%??}'/; s/^const BUILD_ID = '[0-9]+'/const BUILD_ID = '$S'/" "$f"
done
echo "Stamped $# page(s) with version ${S%??}"
