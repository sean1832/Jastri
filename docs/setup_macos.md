# Set up Jastri on macOS

## Install the tools

1. Install the Xcode Command Line Tools, which include Git. The full Xcode is not needed.

   ```bash
   xcode-select --install
   ```

2. Install [Node.js](https://nodejs.org/en/download) 26 (LTS).
3. Install [Rust](https://rustup.rs):

   ```bash
   curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
   ```

Open a new terminal afterwards, so that it finds the tools.

## Run Jastri

```bash
git clone https://github.com/sean1832/Jastri.git
cd Jastri
npm install
npm run tauri dev
```

The first start takes a few minutes, as it compiles the Rust libraries.

## Build a release

The app runs on both Apple Silicon and Intel, so add the Rust targets of both once:

```bash
rustup target add aarch64-apple-darwin x86_64-apple-darwin
```

Then build it:

```bash
npm run release
```

The installer is `src-tauri/target/installers/Jastri_<version>_macos_universal.dmg`. Open it and drag Jastri into the Applications folder.

### Open a downloaded copy

Jastri is not signed with an Apple certificate, so macOS blocks a copy that was downloaded. To allow it:

1. Try to open Jastri once.
2. Open System Settings, then Privacy & Security.
3. Choose "Open Anyway".
