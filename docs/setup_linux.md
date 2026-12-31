# Set up Jastri on Linux

## Install the tools

These steps are for Ubuntu 22.04 or later, and Debian 12 or later. For another distribution, install its packages from the [Tauri page](https://v2.tauri.app/start/prerequisites/#linux) in step 1. Steps 2 and 3 stay the same.

1. Install Git, the build tools, and WebKitGTK:

   ```bash
   sudo apt update
   sudo apt install git curl build-essential file libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev libxdo-dev patchelf xdg-utils
   ```

2. Install [Rust](https://rustup.rs):

   ```bash
   curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
   . "$HOME/.cargo/env"
   ```

3. Install Node.js 26 with [nvm](https://github.com/nvm-sh/nvm), as the version in the package manager is often too old:

   ```bash
   curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.42.0/install.sh | bash
   . "$HOME/.nvm/nvm.sh"
   nvm install 26
   ```

## Run Jastri

```bash
git clone https://github.com/sean1832/Jastri.git
cd Jastri
npm install
npm run tauri dev
```

The first start takes a few minutes, as it compiles the Rust libraries.

## Build a release

```bash
npm run release
```

The files are in `src-tauri/target/installers/`:

| File | Use |
| --- | --- |
| `Jastri_<version>_linux_x64.deb` | Installer for Debian and Ubuntu |
| `Jastri_<version>_linux_x64.AppImage` | Runs on other distributions without installing |

To install the `.deb`:

```bash
sudo apt install ./src-tauri/target/installers/Jastri_*_linux_x64.deb
```

To run the `.AppImage`:

```bash
chmod +x src-tauri/target/installers/Jastri_*_linux_x64.AppImage
./src-tauri/target/installers/Jastri_*_linux_x64.AppImage
```

A build only runs on systems as new as the one that made it, or newer.
