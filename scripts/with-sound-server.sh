#!/bin/sh
# Runs a command next to a private PulseAudio server with virtual devices:
# RoomSpeakers, SecondSpeakers, and RoomMicrophone, which hears RoomSpeakers.
# Does not touch the sound server of the desktop.
set -eu
dir=$(mktemp -d)
export CARGO_HOME="${CARGO_HOME:-$(dirname "$(dirname "$(command -v cargo)")")}"
export RUSTUP_HOME="${RUSTUP_HOME:-$(dirname "$CARGO_HOME")/.rustup}"
export XDG_RUNTIME_DIR="$dir" PULSE_RUNTIME_PATH="$dir" HOME="$dir"
export PULSE_SERVER="unix:$dir/native"
# Server and app must find the same cookie, and they look for it in different places if this is set.
unset XDG_CONFIG_HOME
pulseaudio -n --daemonize=no --exit-idle-time=-1 --log-level=error \
  -L "module-native-protocol-unix socket=$dir/native auth-anonymous=1" &
server=$!
trap 'kill "$server"; wait "$server" 2>/dev/null || true; rm -rf "$dir"' EXIT
for _ in 1 2 3 4 5 6 7 8 9 10; do
  pactl info >/dev/null 2>&1 && break
  sleep 0.3
done

pactl load-module module-null-sink sink_name=second rate=44100 \
  sink_properties=device.description=SecondSpeakers >/dev/null
ROOM_MODULE=$(pactl load-module module-null-sink sink_name=room rate=48000 \
  sink_properties=device.description=RoomSpeakers)
export ROOM_MODULE
pactl load-module module-remap-source source_name=mic master=room.monitor \
  source_properties=device.description=RoomMicrophone >/dev/null
pactl set-default-sink room
pactl set-default-source mic
"$@"
