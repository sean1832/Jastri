# Set up Jastri on Windows

## Install the tools

- [Git](https://git-scm.com/download/win)
- [Node.js](https://nodejs.org/en/download) 26 (LTS)
- [Microsoft C++ Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/), with "Desktop development with C++" selected
- [Rust](https://rustup.rs)

Or install all of them in PowerShell:

```powershell
winget install --id Git.Git
winget install --id OpenJS.NodeJS.LTS
winget install --id Microsoft.VisualStudio.BuildTools --override "--wait --passive --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended"
winget install --id Rustlang.Rustup
```

Open a new terminal afterwards, so that it finds the tools.

## Run Jastri

```powershell
git clone https://github.com/sean1832/Jastri.git
cd Jastri
npm install
npm run tauri dev
```

The first start takes a few minutes, as it compiles the Rust libraries.

## Build a release

```powershell
npm run release
```

The files are in `src-tauri/target/installers/`:

| File | Use |
| --- | --- |
| `Jastri_<version>_windows_x64-setup.exe` | Installer |
| `Jastri_<version>_windows_x64.zip` | Runs without installing |
