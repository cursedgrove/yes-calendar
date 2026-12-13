#!/bin/sh
# Copy the test site to the real site: test/css -> css, test/js -> js (not site.js: that one says which
# Google script to use), and the test pages -> the real pages (without "test/" in the links, the TEST title
# and the red TEST banner). Then stamps the real pages. Review with "git diff", commit, push.
# Usage: ./publish.sh
cd "$(dirname "$0")" || exit 1
set -e
rm -rf css js.new && cp -r test/css css
mkdir js.new && cp -r test/js/. js.new/ && cp js/site.js js.new/site.js && rm -rf js && mv js.new js
for t in test.html:index.html test-admin.html:admin.html test-it.html:it.html test-director.html:director.html; do
  src=${t%%:*}; dst=${t##*:}
  sed -E 's#(href|src)="test/#\1="#g' "$src" > "$dst"
done
./stamp.sh index.html admin.html it.html director.html
echo "Real site now matches the test site. Check: git diff --stat"
