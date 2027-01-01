# Jastri Features

Jastri edits JSON files through a form. The user adds and fills in fields. The app writes plain JSON.

Target use: any JSON file. Examples are application settings, game configuration, machine learning experiments, translations, and website content.

Terms are defined in [GLOSSARY.md](GLOSSARY.md).

## Files

| Piece | File | Role |
| --- | --- | --- |
| Data | `content.json` | Plain JSON. The app adds no keys of its own. |
| Sidecar | `content.json.jastri` | Templates, descriptions, rules, and item types of one data file. Optional. |

From 0.2, a folder opened as a project keeps these in `.jastri/` instead.

## Versions

Versions read major, minor, patch, such as `0.1.0`.

| Part | Responsible |
| --- | --- |
| Major | A change that breaks existing sidecars or `.jastri/` files. `1.0.0` is the first version with a stable format |
| Minor | A new milestone, such as folders in 0.2 |
| Patch | Fixes, and features that build on the current milestone. Never breaks existing files |

Before `1.0.0`, a minor version may also change the format of these files.

## Milestones

Each milestone has a file with the features of each version, done and planned. When an urgent fix takes the next number, the planned versions after it move up by one.

| Milestone | State |
| --- | --- |
| [0.1: foundation](docs/milestones/0.1.md) | Released, more planned for 0.1.x |
| [0.2: folders and preferences](docs/milestones/0.2.md) | Planned |
| [0.3: movable panels](docs/milestones/0.3.md) | Planned |

## Backlog

- Links between files. The user marks which fields are links.
- Links between items: a field that holds the ID of an item in another list, picked from a list.
- Show what changed since the last Git commit.
- Compare two files and list missing keys, such as two translations.
- Custom layout, with the standard form as the default.
- Video and audio fields, stored as a path or link. Preview for local files.
- Images stored as a link.
- Embed an image as Base64.
- File path field, picked by dialog.
- Update relative paths on Save As to another folder.
- Open older encodings by choice.
- Other formats for dates and times, set in the settings form.
- Text length and pattern checks.
- User themes as files, to share with others.
- Web previews, with web access off by default.
- Faster "Find matches" for thousands of separate lists. 5,000 lists, each in an item of a mixed list, take about 9 s to attach. The window stays usable and shows progress. `attachMatches` in `template-search.ts` goes through the whole file once per list, and could do all lists in one pass.

## Not planned

- Showing or adding comments in the form. The JSON view shows them.
- Full JSON Schema support.
- YAML and TOML.
- Server sync or several users at once.
- Git commits, branches, and pushes.
- A plugin system.
- Free docking, where any part of the window splits, stacks, or floats.
