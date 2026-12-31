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
  <a href="#installation">Installation</a> &nbsp;|&nbsp;
  <a href="#contributing">Contributing</a> &nbsp;|&nbsp;
  <a href="#license">License</a>
</p>

## Features

- **Form for any JSON file:** edit nested objects and lists on one page, with a box that fits each value, such as a date, a colour, a choice, or a slider.
- **JSON beside it:** edit the text too. The form and the JSON follow each other and share one undo history.
- **Templates:** turn an object into a template, and add more of the same. Change one field in every copy at once.
- **Checks:** mark a field as required or unique, or give it options, a min, and a max. Problems show beside the field and in a list, and never stop you from saving.
- **Your file stays yours:** only what you change is written. Comments, number formats, and the layout of the rest stay as they are.
- **Plain JSON:** templates and settings go into a second file, `<name>.json.jastri`. The data file gets no extra keys.
- **Offline:** Jastri never contacts the web.

See [FEATURES.md](FEATURES.md) for the full list and what is planned.

## Installation

Download Jastri from the [releases page](https://github.com/sean1832/Jastri/releases), or [build it yourself](CONTRIBUTING.md#building-a-release).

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
