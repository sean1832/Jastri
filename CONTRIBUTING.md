# Contributing to Jastri

## Setup

You need:

- Node.js 26, the version that the checks on GitHub use
- Rust, installed with [rustup](https://rustup.rs)
- The [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for your system. See [macOS](#macos) and [Linux](#linux) below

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

### Linux

The Tauri prerequisites are WebKitGTK 4.1 and some build tools. On Ubuntu 22.04 or later, and on Debian 12 or later:

```bash
sudo apt update
sudo apt install build-essential file libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev libxdo-dev patchelf xdg-utils
```

The Tauri page lists the packages of other distributions.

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

## Performance Measurement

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
npm run release
```

It builds the installers for the system that it runs on, and puts them in `src-tauri/target/installers/`. On Windows it also writes a `.zip`, for running the app without installing it. It stops when the version differs between files, or when `THIRD_PARTY_LICENSES.txt` is out of date.

### macOS

The app for macOS can only be built on a Mac. The installer has one app for both kinds of chip, Apple Silicon and Intel, so it needs the Rust targets of both:

```bash
rustup target add aarch64-apple-darwin x86_64-apple-darwin
npm run release
```

To build only the app, for the chip of your Mac, and open it:

```bash
npm run tauri build -- --bundles app
open src-tauri/target/release/bundle/macos/Jastri.app
```

To install it, drag `Jastri.app` into the Applications folder.

The app is not signed with an Apple certificate, so macOS blocks it on a Mac that downloaded it. To allow it there:

1. Try to open the app once.
2. Open System Settings, then Privacy & Security.
3. Choose "Open Anyway".

### Linux

`npm run release` builds a `.deb` for Debian and Ubuntu, and an `.AppImage` for other distributions. In `src-tauri/target/installers/`:

```bash
sudo apt install ./Jastri_0.1.0_amd64.deb
```

The `.AppImage` runs without installing, once it is allowed to:

```bash
chmod +x Jastri_0.1.0_amd64.AppImage
./Jastri_0.1.0_amd64.AppImage
```

An app only runs on systems as new as the one that built it, or newer. GitHub builds the release on Ubuntu 22.04.

## Publishing a release

1. Set the new version in `package.json`, `src-tauri/tauri.conf.json`, and `src-tauri/Cargo.toml`.
2. Write it to both lock files: run `npm install` in the project folder, and `cargo update --workspace` in `src-tauri/`.
3. Merge the change to `master`, once its checks have passed.
4. Push a tag with that version:

   ```bash
   git tag v0.1.0
   git push origin v0.1.0
   ```

5. GitHub builds the installers for all three systems and puts them in a draft on the releases page.
6. Try the installers, edit the notes, and publish the draft.

To try the installers without a release, run the "Release" workflow by hand on the Actions page. They are under "Artifacts" of that run for 7 days.

## License

Jastri is under [GPL-3.0-or-later](LICENSE). By contributing, you agree that your work is under the same license.
