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
  <a href="https://jastri.zekezhang.com">Website</a> &nbsp;|&nbsp;
  <a href="#features">Features</a> &nbsp;|&nbsp;
  <a href="#installation">Installation</a> &nbsp;|&nbsp;
  <a href="#contributing">Contributing</a> &nbsp;|&nbsp;
  <a href="#license">License</a>
</p>

<p align="center">
  <img src="docs/images/form-and-json.png" alt="A cafe's JSON file in Jastri, as a form on the left and as text on the right. Half of the window is in the light theme, half in the dark one." width="900">
</p>

## Features

- Edit any JSON file as a form, including nested objects and lists.
- Pick dates, times, and colours, choose from a list of options, or drag a slider.
- Show the JSON next to the form and edit either one.
- Turn an object into a template and reuse it. You can change a field in every copy at once.
- Make fields required or unique, or limit a number to a range. Problems are listed, but you can still save.
- Comments, number formats, and layout are kept when you save.
- Templates and settings are saved in a separate `.jastri` file, so your JSON stays plain.
- Works offline.

See [FEATURES.md](FEATURES.md) for the full list and what is planned.

## Installation

Download Jastri from the [releases page](https://github.com/sean1832/Jastri/releases/latest), or [build it yourself](CONTRIBUTING.md#setup).

## Contributing

[CONTRIBUTING.md](CONTRIBUTING.md) explains how to run Jastri from its source code, check a change, and open a pull request.

## Credits

- Icons: [Lucide](https://lucide.dev), ISC license
- Replace icons: [Codicons](https://github.com/microsoft/vscode-codicons) by Microsoft, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)

## License

Copyright (C) 2026 Zeke Zhang (sean1832)

Jastri is free software under the [GNU General Public License](LICENSE), version 3 or any later version. It comes without any warranty. Anyone who passes on a copy, changed or not, must offer its source code under the same license.

The license covers the app, not the JSON files that you make with it. Please give a changed version another name and logo.

The licenses of the libraries inside the app are in [THIRD_PARTY_LICENSES.txt](THIRD_PARTY_LICENSES.txt).
