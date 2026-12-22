# LiveBench

A virtual electronics test bench for learning, specialised in audio.

The structure and the reasons for it are in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Development

Needs Node 22.12 or newer, pnpm and Rust. On Fedora also `alsa-lib-devel`.

```
pnpm install
pnpm core        # build the native simulation core
pnpm dev         # run the app with live reload
pnpm check       # formatting, lint, types, unit tests
pnpm build && pnpm test:app   # test the real app
```
