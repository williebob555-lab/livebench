# Music that comes with LiveBench

The start of a file's name says where it is played:

| Name starts with | Played                                                             |
| ---------------- | ------------------------------------------------------------------ |
| `Menu`           | on the start screen                                                |
| `Workspace`      | while a circuit is open, in random order                           |
| `Campaign`       | on the skill tree and in the shop. Without one, the music goes on. |

For example `Menu.ogg`, `Workspace 1.ogg` and `Workspace - Night shift.ogg`. Add files as Ogg Opus,
because WAV would make every update of the app much larger:

```sh
ffmpeg -i "Workspace 1.wav" -c:a libopus -b:a 160k "Workspace 1.ogg"
```

To try tracks without building the app, put them into `Music` in the LiveBench folder, also as WAV.
A file there replaces the one with the same name here.
