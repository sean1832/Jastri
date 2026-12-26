# Jastri Features

Jastri edits JSON files through a form. The user adds and fills in fields. The app writes plain JSON.

Target use: config files, small website content, and tool data kept as JSON.

Terms are defined in docs/ARCHITECTURE.md.

## Files

| Piece | File | Role |
| --- | --- | --- |
| Data | `content.json` | Plain JSON. The app adds no keys of its own. |
| Templates | `.jastri/templates.json` | Templates, shared by every file in the project. Optional. |
| Settings | `.jastri/schemas/content.schema.json` | Labels, rules, and item types of one data file. Optional. |

## First release

### 1. Files

- [ ] New, Open, Save, and Save As.
- [ ] Open by dropping a file on the window.
- [ ] Recent files.
- [ ] Keep key order and number text, so `1.0` does not become `1`.
- [ ] Keep encoding, line ending, and indentation. UTF-8 and UTF-16.
- [ ] Mark unsaved changes, and ask before losing them.
- [ ] Notice a change made outside the app, and offer to reload.
- [ ] Explain why a file cannot be opened, with the line.

### 2. Adding and editing

- [ ] Add a field or item from a menu of types.
- [ ] Add another of the same type with Enter.
- [ ] Rename, retype, duplicate, move, and remove.
- [ ] Paste JSON as a field or item.
- [ ] Undo and redo.
- [ ] Work with the keyboard alone.

### 3. Field types

- [ ] Text, single line and multiline.
- [ ] Number, with min and max.
- [ ] Boolean.
- [ ] Choice, from a list of options.
- [ ] Date.
- [ ] Colour, stored as a hex string.
- [ ] Null.
- [ ] Group.
- [ ] List, of any type, one type, or a template. Lists of lists included.

### 4. Form

- [ ] Whole file on one page, with groups and lists that open in place.
- [ ] Pinned headings that show where the user is.
- [ ] Table for a list whose items hold single values.
- [ ] Own scroll area for a long list.

### 5. Templates

- [ ] Make a template from a group or list.
- [ ] Set a template as the item type of a list.
- [ ] Add a template anywhere.
- [ ] Edit, rename, and delete a template.
- [ ] Offer fields that an item lacks, and mark extra ones.

### 6. Settings and checks

- [ ] Side panel that follows the selected field.
- [ ] Label, description, required, options, min, max, and layout.
- [ ] Message beside the field, and a list of all problems.
- [ ] Lock structure.
- [ ] Leave out a blank value that a template remembers.

### 7. Project folder

- [ ] Find the nearest `.jastri/` folder above the file.
- [ ] Ask where to create it, the first time there is something to keep.
- [ ] Share templates between the files of a project.
- [ ] Read and write schema files. Keep keywords the app does not use.
- [ ] Reconnect settings after a data file has moved.

### 8. Finding things

- [ ] Outline of groups and lists.
- [ ] Search by name or value.
- [ ] JSON view beside the form, marking the selected field.

### 9. Platform

- [ ] Windows, macOS, and Linux.
- [ ] Light and dark theme.
- [ ] No web access.

## Backlog

- Several open files in tabs.
- Settings screen, with a choice of where schema files go: `.jastri/`, beside the data, or not at all.
- Open a folder.
- Image, video, and audio fields, stored as a path or link. Preview for local files.
- Embed an image as Base64.
- File path field, picked by dialog.
- Update relative paths on Save As to another folder.
- Open older encodings by choice.
- Date and time field.
- Text length and pattern checks.
- Reorder by dragging.
- User themes.
- Web previews, with web access off by default.

## Not planned

- Comments in JSON.
- Full JSON Schema support.
- YAML and TOML.
- Server sync or several users at once.
- Git integration.
- A plugin system.

## Build order

1. Clean app: starter code removed, permissions set, Tailwind theme, builds and tests on all three systems.
2. Document: JSON reader and writer, edits, undo.
3. Files: open, save, encodings, recent files, start screen.
4. Form: rows, groups, lists, add menu, long lists.
5. Templates, settings panel, and project folder.
6. Problems, search, JSON view, and lock.
