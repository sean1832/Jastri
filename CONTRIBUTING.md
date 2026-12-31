# Contributing to Jastri

## Setup

You need:

- Node.js 26, the version that the checks on GitHub use
- Rust, installed with [rustup](https://rustup.rs)
- The [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for your system. For a Mac, see [macOS](#macos) below

Then get the code and start the app:

```bash
git clone https://github.com/sean1832/Jastri.git
cd Jastri
npm install
npm run tauri dev
```

The first start takes a few minutes, as it compiles the Rust libraries. After that, a change in `src/` shows at once.

### macOS

The Tauri prerequisites are the Xcode Command Line Tools. The full Xcode is not needed.

```bash
xcode-select --install
```

## Documentation Maps

| File | Holds |
| --- | --- |
| [FEATURES.md](FEATURES.md) | What Jastri does, what is planned, and what is not |
| [GLOSSARY.md](GLOSSARY.md) | What each term means, in the code and on screen |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | How the app is built, and why |
| [docs/CONVENTIONS.md](docs/CONVENTIONS.md) | Where code lives, names, messages, style, and tests |

## Making a change

1. For a new feature, open an issue first. It may be planned already, or listed under "Not planned" in FEATURES.md.
2. Start a branch from `master`, named after the kind of change, the part, and the topic, such as `feat/window-outline` or `fix/form-drag-rows`.
3. Keep to the conventions. A fixed bug gets a test that failed before the fix.
4. Update the docs in the same change: FEATURES.md for a finished feature, ARCHITECTURE.md for how it behaves, and GLOSSARY.md for a new term.
5. Run the checks below.
6. Open a pull request to `master`. Say why the change is needed. Add a screenshot when something on screen changes.

A commit message has the form of [Conventional Commits](https://www.conventionalcommits.org), with the part of the app in brackets:

```
feat(window): list the tabs that do not fit in the bar
fix(form): line up a tall row with the first line of its text
```

## Checks

GitHub runs these on Windows, macOS, and Linux for every pull request that changes more than docs.

In the project folder:

```bash
npm run check
npm test
```

In `src-tauri/`:

```bash
cargo fmt --check
cargo clippy --all-targets --locked -- -D warnings
cargo test --locked
```

Prettier formats the code: `npx prettier --write <changed files>`. Leave out Markdown files, `index.html`, `src/lib/document/json.ts`, and `src/lib/document/value.test.ts`.

## Changing a library

After a library was added, updated, or removed, run:

```bash
npm run licenses
```

It writes `THIRD_PARTY_LICENSES.txt` again, which the installers include. It stops when a library has no license text, and says where to add one.

## Measuring speed

`npm run tauri dev` prints slow actions and steps to the console of the window. Open it with Ctrl+Shift+I, or with Cmd+Option+I on macOS.

```
profile step="read JSON" ms=41.8
profile action=keydown+input total_ms=64 wait_ms=4 code_ms=32 draw_ms=27
```

An action is timed from the key press or click until its result is on screen. Actions under 16 ms are not printed.

Development is slower than the release. For the speed of the release, build a copy that keeps the timers and the console:

```bash
npm run profile
```

It writes `src-tauri/target/release/jastri-profile`, which is only for measuring. The release build has none of this code.

## Building a release

```bash
npm run tauri build
```

It builds the app and its installers for the system that it runs on. The app is in `src-tauri/target/release/`, and the installers are in `bundle/` inside that folder.

### macOS

The app for macOS can only be built on a Mac. It runs on Macs with the same kind of chip, Apple Silicon or Intel.

To build the app without its installer, and open it:

```bash
npm run tauri build -- --bundles app
open src-tauri/target/release/bundle/macos/Jastri.app
```

To install it, drag `Jastri.app` into the Applications folder.

The app is not signed with an Apple certificate, so macOS blocks it on a Mac that downloaded it. To allow it there:

1. Try to open the app once.
2. Open System Settings, then Privacy & Security.
3. Choose "Open Anyway".

## License

Jastri is under [GPL-3.0-or-later](LICENSE). By contributing, you agree that your work is under the same license.
