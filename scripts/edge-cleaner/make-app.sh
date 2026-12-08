#!/bin/bash
# Builds ~/Applications/Edge Cleaner.app: a Dock launcher that opens this folder's index.html
# in its own Chrome window. Same kind of launcher as "SC Prints 3D.app", but with no server:
# the page runs straight from the file. Run again after moving the repo.
#
# make-app.sh --send: builds a copy to give to someone else, with index.html and edge-clean.js
# inside the app (a snapshot of them as they are now), zipped to ~/Desktop/Edge Cleaner.zip.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
SEND="$([ "${1:-}" = "--send" ] && echo 1 || true)"

if [ -n "$SEND" ]; then
  APP="$TMP/out/Edge Cleaner.app"
  ZIP="$HOME/Desktop/Edge Cleaner.zip"
  cat > "$TMP/main.applescript" <<'EOF'
-- Edge Cleaner: opens the copy of the tool inside this app (Contents/Resources/open.sh).
do shell script "/bin/sh " & quoted form of (POSIX path of (path to resource "open.sh"))
EOF
else
  APP="$HOME/Applications/Edge Cleaner.app"
  PAGE="file://$(printf '%s' "$HERE/index.html" | sed 's/ /%20/g')"
  cat > "$TMP/main.applescript" <<EOF
-- Edge Cleaner: opens the tool in its own Chrome window (the default browser if Chrome is missing).
do shell script "if [ -d '/Applications/Google Chrome.app' ]; then open -na 'Google Chrome' --args --app='$PAGE'; else open '$PAGE'; fi"
EOF
fi
mkdir -p "$(dirname "$APP")"
rm -rf "$APP"
osacompile -o "$APP" "$TMP/main.applescript"

# Icon: app-icon.png (1024 px) becomes the applet's icon.
mkdir "$TMP/i.iconset"
for s in 16 32 128 256 512; do
  sips -z $s $s "$HERE/app-icon.png" --out "$TMP/i.iconset/icon_${s}x${s}.png" >/dev/null
  sips -z $((s * 2)) $((s * 2)) "$HERE/app-icon.png" --out "$TMP/i.iconset/icon_${s}x${s}@2x.png" >/dev/null
done
iconutil -c icns "$TMP/i.iconset" -o "$APP/Contents/Resources/applet.icns"
rm -f "$APP/Contents/Resources/Assets.car" # would win over applet.icns

P="$APP/Contents/Info.plist"
plutil -replace CFBundleIdentifier -string au.com.scprints.edgecleaner "$P"
plutil -replace CFBundleName -string "Edge Cleaner" "$P"
plutil -replace LSUIElement -bool true "$P" # the launcher itself shows no second Dock icon
plutil -replace OSAAppletShowStartupScreen -bool false "$P"
plutil -remove CFBundleIconName "$P" 2>/dev/null || true

if [ -n "$SEND" ]; then
  R="$APP/Contents/Resources"
  mkdir "$R/tool"
  cp "$HERE/index.html" "$HERE/edge-clean.js" "$R/tool/"
  # The app finds its own folder when opened, so it works wherever it is copied to.
  cat > "$R/open.sh" <<'EOF'
#!/bin/sh
# Opens the bundled tool in its own Chrome window (the default browser if Chrome is missing).
page="$(cd "$(dirname "$0")/tool" && pwd)/index.html"
url="file://$(printf '%s' "$page" | sed -e 's/%/%25/g' -e 's/ /%20/g' -e 's/#/%23/g' -e 's/?/%3F/g')"
if [ -d '/Applications/Google Chrome.app' ]; then open -na 'Google Chrome' --args --app="$url"; else open "$url"; fi
EOF
fi

codesign --force --deep -s - "$APP" 2>/dev/null # after the last file goes in, or macOS calls the app damaged
touch "$APP"
if [ -n "$SEND" ]; then
  rm -f "$ZIP"
  ditto -c -k --keepParent "$APP" "$ZIP" # ditto keeps the signature; Finder-style zip
  echo "Built $ZIP"
else
  echo "Built $APP -> $PAGE"
fi
