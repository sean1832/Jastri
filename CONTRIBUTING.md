# Contributing to Jastri

## Setup

Follow the guide for your system. It covers the tools to install, how to run Jastri, and how to build a release.

- [Windows](docs/setup_windows.md)
- [macOS](docs/setup_macos.md)
- [Linux](docs/setup_linux.md)

## Reporting a bug

Choose "Report an issue" in the Help menu of Jastri. It opens the form on GitHub with your version and system filled in.

## Making a change

1. For a new feature, open an [issue](https://github.com/sean1832/Jastri/issues/new/choose) first. It may be planned already in [docs/milestones/](docs/milestones/), or listed under "Not planned" in [FEATURES.md](FEATURES.md).
2. Start a branch from `master`, named after the kind of change, the part, and the topic, such as `feat/window-outline` or `fix/form-drag-rows`.
3. Keep to the [conventions](docs/CONVENTIONS.md). A fixed bug gets a test that failed before the fix.
4. Update the docs in the same change: the milestone in [docs/milestones/](docs/milestones/) for a finished feature, ARCHITECTURE.md for how it behaves, and GLOSSARY.md for a new term.
5. Run the [tests](#tests).
6. Open a pull request to `master`. Say why the change is needed. Add a screenshot when something on screen changes.

A commit message has the form of [Conventional Commits](https://www.conventionalcommits.org), with the part of the app in brackets:

```
feat(window): list the tabs that do not fit in the bar
fix(form): line up a tall row with the first line of its text
```

A change to the website has the type `website`, without brackets. `feat` and `fix` are for the app.

```
website: show both Linux downloads in hero
```

## Tests

GitHub runs these for every pull request, but only for the part that changed: the frontend on Linux, and Rust on Windows, macOS, and Linux.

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

After a library was added, updated, or removed, also run `npm run licenses`. It writes `THIRD_PARTY_LICENSES.txt` again, which the installers include. It stops when a library has no license text, and says where to add one.

## Other documents

| File | Holds |
| --- | --- |
| [FEATURES.md](FEATURES.md) | Milestones, the backlog, and what is not planned |
| [docs/milestones/](docs/milestones/) | Features of each milestone, done and planned |
| [GLOSSARY.md](GLOSSARY.md) | What each term means, in the code and on screen |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | How the app is built, and why |
| [docs/CONVENTIONS.md](docs/CONVENTIONS.md) | Where code lives, names, messages, style, and tests |
| [docs/measure_speed.md](docs/measure_speed.md) | How to find out what is slow |
| [docs/publish_release.md](docs/publish_release.md) | How to publish a new version |

## License

Jastri is under [GPL-3.0-or-later](LICENSE). By contributing, you agree that your work is under the same license.
