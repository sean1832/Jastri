<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="src-tauri/icons/source/wordmark-on-dark.svg">
    <img src="src-tauri/icons/source/wordmark-on-light.svg" alt="Jastri" width="320">
  </picture>
</h1>

<p align="center">
  A simple, local desktop app for viewing, editing, and creating JSON files through a form.
</p>

<p align="center">
  <a href="#features">Features</a> &nbsp;|&nbsp;
  <a href="#development">Development</a> &nbsp;|&nbsp;
  <a href="#documentation">Documentation</a>
</p>

> [!NOTE]
> Jastri is being rebuilt with Tauri and Svelte. It is not ready to use yet.

## Features

Planned for 0.1, the first release:

- Edit any JSON file in a clear form, including nested objects and lists.
- Add fields freely, then turn an object you made into a template.
- Set rules such as required, options, and ranges, and see problems beside the field.
- Keep the data file plain JSON. Templates and rules are saved in a separate file.
- Work fully offline.

See [FEATURES.md](FEATURES.md) for the full list and build order.

## Development

### Prerequisites

- Node.js
- Rust
- The [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for your system

### Installation

```bash
git clone https://github.com/sean1832/jastri.git
cd jastri
npm install
```

### Running the app

```bash
npm run tauri dev
```

### Measuring speed

`npm run tauri dev` prints slow actions and steps to the console of the window. Right-click the window and choose Inspect to see it.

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

### Documentation

- [Glossary](GLOSSARY.md): what each term means
- [Architecture](docs/ARCHITECTURE.md): how the app is built
- [Conventions](docs/CONVENTIONS.md): where code lives and what to call it

## Credits

- Icons: [Lucide](https://lucide.dev), ISC license
- Replace icons: [Codicons](https://github.com/microsoft/vscode-codicons) by Microsoft, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)

## License

Copyright (C) 2026 Zeke Zhang (sean1832)

Jastri is free software under the [GNU General Public License](LICENSE), version 3 or any later version. It comes without any warranty. Anyone who passes on a copy, changed or not, must offer its source code under the same license.

The license covers the app, not the JSON files that you make with it. Please give a changed version another name and logo.

The licenses of the libraries inside the app are in [THIRD_PARTY_LICENSES.txt](THIRD_PARTY_LICENSES.txt).
