#!/bin/sh
# Tests the real audio backend against virtual sound devices.
set -eu
cd "$(dirname "$0")/.."
cargo test -p bench-audio --test sound_server --no-run
exec scripts/with-sound-server.sh cargo test -p bench-audio --test sound_server -- --ignored --nocapture
