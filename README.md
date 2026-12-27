# Jastri

A simple, local desktop app for viewing, editing, and creating JSON files through a form.

Jastri is being rebuilt with Tauri and Svelte. It is not ready to use yet.

## Features

Planned for 0.1, the first release:

- Edit any JSON file in a clear form, including nested groups and lists.
- Add fields freely, then turn a group you made into a template.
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

### Documentation

- [Glossary](GLOSSARY.md): what each term means
- [Architecture](docs/ARCHITECTURE.md): how the app is built
- [Conventions](docs/CONVENTIONS.md): where code lives and what to call it
