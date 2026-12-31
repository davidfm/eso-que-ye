# Eso qué ye?

A web app for recognising and transcribing traditional Asturian instrumental folk music. It listens to a melody, transcribes it to sheet music, and searches the [AsturTrad](https://asturtrad.eu) tune library for matches. Runs entirely in the browser with no internet connection required.

> This project is a fork of [FolkFriend](https://github.com/TomWyllie/folkfriend)
> by [Tom Wyllie](https://github.com/TomWyllie), adapted to use the AsturTrad library.
> All credit for the recognition engine, architecture, and original app goes to Tom.
> The original app lives at [folkfriend.app](https://folkfriend.app).

## License

This project is licensed under [GPL-3.0](LICENSE). As required by the license, the source code is open, all original copyright notices are preserved, and modifications are noted.

### Origin of the code

- This project was forked from FolkFriend on 29 March 2026, from commit [`d1faa84`](https://github.com/TomWyllie/folkfriend/commit/d1faa842fde4b5383e542980efe94e548e4789b2) (5 December 2024, [archived](https://web.archive.org/web/20261228122617/https://github.com/TomWyllie/folkfriend/commit/d1faa842fde4b5383e542980efe94e548e4789b2)). That version was published under [GPL-3.0](https://github.com/TomWyllie/folkfriend/blob/d1faa842fde4b5383e542980efe94e548e4789b2/LICENSE) ([archived](https://web.archive.org/web/20261228122801/https://github.com/TomWyllie/folkfriend/blob/d1faa842fde4b5383e542980efe94e548e4789b2/LICENSE)).
- On 15 December 2026, FolkFriend [replaced its GPL-3.0 license](https://github.com/TomWyllie/folkfriend/commit/e029e1f7dc04bab8d58daf48a3c88b53ccbc3ed7) with an "All rights reserved" notice ([archived](https://web.archive.org/web/20261228123611/https://github.com/TomWyllie/folkfriend/commit/e029e1f7dc04bab8d58daf48a3c88b53ccbc3ed7.patch)). This does not affect the earlier version this project is based on, which was released under GPL-3.0.
- This project contains no FolkFriend code published after `d1faa84`, and remains under GPL-3.0.
- In this repository, `d1faa84` appears as `195bb9f`. An API key was removed from the history, which changed the commit hashes. The code is otherwise the same.

---

## Getting started

### Prerequisites

Install [mise](https://mise.jdx.dev) to manage Rust and Node:

```bash
curl https://mise.run | sh
# Follow the prompt to activate mise in your shell, then:
mise install
```

### Setup

```bash
mise run setup      # install wasm-pack and npm dependencies (once)
mise run wasm       # compile Rust → WebAssembly (re-run when Rust code changes)
```

Download the latest tune index from the AsturTrad releases into `app/public/` (needs `gh auth login`):

```bash
mise run index      # re-run to pick up new tunes
```

### Development server

```bash
mise run dev        # starts at http://localhost:8080
```

### Production build

```bash
mise run build      # output in app/dist/
```

Set `SOURCE_COMMIT` to the full commit hash to link the help page to the exact source of that build.

### Deployment

Pushing to this repository doesn't deploy anything. A separate private repository holds the deployment configuration and builds a chosen commit of this one with the scripts above.

---

## Repository structure

| Directory | Description |
|---|---|
| `app/` | Vue.js PWA source code |
| `rust/` | Recognition engine source code (Rust, compiled to WASM) |
| `rust/wavs/` | Sample audio files for testing |

