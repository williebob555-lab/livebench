#!/bin/sh
# Checks that the installed rpm fits into the desktop: menu entry, icons, file type, software centre.
set -eu
id=io.github.williebob555_lab.livebench
desktop-file-validate /usr/share/applications/livebench.desktop
appstreamcli validate --no-net "/usr/share/metainfo/$id.metainfo.xml"
for size in 16 22 24 32 48 64 128 256 512; do
  test -f "/usr/share/icons/hicolor/${size}x${size}/apps/livebench.png"
done
test -f /usr/share/icons/hicolor/scalable/apps/livebench.svg
test "$(xdg-mime query default application/x-livebench+json)" = livebench.desktop
if ldd /opt/LiveBench/livebench /opt/LiveBench/resources/core/bench_core.node | grep 'not found'; then
  echo 'The package does not ask for every library it needs' >&2
  exit 1
fi
