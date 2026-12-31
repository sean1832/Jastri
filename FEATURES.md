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
| Minor | New features |
| Patch | Fixes only |

Before `1.0.0`, a minor version may also change the format of these files.

## 0.1: foundation

### 1. Files

- [x] New, Open, Save, and Save As.
- [x] Open by dropping a file on the window.
- [x] Recent files.
- [x] Change only what the user changed. The rest of the file stays character for character, so `1.0` does not become `1`.
- [x] Open files with comments or trailing commas, and keep both. Comments are not shown.
- [x] Keep the encoding. UTF-8 and UTF-16.
- [x] Mark unsaved changes, and ask before losing them.
- [x] Notice a change made outside the app, and offer to reload.
- [x] Explain why a file cannot be opened, with the line.
- [x] Several open files, each in a tab.
- [x] Open several files at once, and move between tabs with the keyboard.
- [x] Close button on each tab. It asks first when the file is unsaved.
- [x] Move a tab to another place in the bar, by dragging it or with the keyboard.
- [x] List of the tabs that do not fit in the bar, to show or close them.

### 2. Adding and editing

- [x] Add a field or item from a menu of types.
- [x] Add another of the same type with Enter.
- [x] Rename, retype, duplicate, move, and remove.
- [x] Drag a field or item to any place in the file, also into another object or list.
- [x] Move a field or item to the top or the bottom of its object or list.
- [x] Paste JSON as a field or item.
- [x] Cut, copy, and paste any row, between open files too. It goes directly below the selected row.
- [x] Paste a piece of a JSON file, such as `"port": 80, "host": "x"`, as several fields.
- [x] Undo and redo.
- [x] Work with the keyboard alone.

### 3. Field types

- [x] Text.
- [x] Text types, listed under Text in the menu:
  - [x] Multiline.
  - [x] Date and time, either or both, stored in ISO 8601 form.
  - [x] UTC offset of a date and time, picked from a list.
  - [x] Picker for the time.
  - [x] Colour, stored as hex or RGB text.
  - [x] Choice, from a list of options.
  - [x] ID that new items, new copies, and duplicates get by themselves.
  - [x] Format of an ID: UUID v4, UUID v7, ULID, or Nano ID. A UUID with or without hyphens. The IDs change with it, and so do the texts that link to them.
- [x] Number, with min and max.
  - [x] Integers only, turned on in the settings form.
  - [x] Slider for a number with both a min and a max, turned on in the settings form.
- [x] Boolean.
- [x] Null.
- [x] Object.
- [x] List, lists of lists included:
  - [x] List of one type, whose items share their settings.
  - [x] Mixed list, with items of any type.
  - [x] Own settings for each item of a mixed list, kept when another program moves the item.
  - [x] List of a template.

### 4. Form

- [x] Whole file on one page, with objects and lists that open in place.
- [x] Right-click a field or item for its menu.
- [x] Pinned headings that show where the user is.

### 5. Templates

- [x] Make a template from an object or list.
- [x] Make a template from scratch.
- [x] Panel at the left with every template of the file, to open, add, rename, and delete them.
- [x] Set a template as the item type of a list.
- [x] Add a template anywhere.
- [x] Edit, rename, and delete a template.
- [x] Offer fields that an item lacks, and mark extra ones.
- [x] Add extra fields to the template from an item.
- [x] Keep a copy linked to its template, or detach it.
- [x] Attach an object or list to a template that it matches.
- [x] Find everything in the file that matches a template, and attach it at once.
- [x] Edit one field in every copy, and fill in the copies that lack it.

### 6. Settings and checks

- [x] Settings form of a field, opened from the row menu.
- [x] Side panel that follows the selected field.
- [x] Drag the edges of the panels to change their width or height.
- [x] Options, min, and max.
- [x] Description of a field, shown by a question mark in its row.
- [x] Required field, with a message while it is blank.
- [x] Unique field, with a message where items of a list repeat a value.
- [x] Mark for a required field, and one for a unique field.
- [x] Message beside the field, and a list of all problems.
- [x] Lock structure.
- [x] Leave out a blank value that a template remembers.

### 7. Sidecar

- [x] Read the sidecar of a file on open and reload.
- [x] Write it on save. Ask first when there is none yet.
- [x] Keep keywords the app does not use.
- [x] Write a sidecar for the new file on Save As.
- [x] Notice a sidecar changed outside the app, and offer to reload it.

### 8. Finding things

- [x] Outline of objects and lists.
- [x] Open and close the outline and the templates, each on its own.
- [x] Search by name or value, in closed objects and lists too.
- [x] Match case, match whole word, and search only keys or only values.
- [x] Highlight the searched text in keys, and the boxes of values that hold it.
- [x] Replace in one search result, or in all of them as one undo step. The settings of a renamed field go with it.

### 9. JSON view

- [x] Edit the JSON as text. The form follows, and nothing is written until Save.
- [x] Keep open rows, the selection, and settings through an edit of the text.
- [x] Switch between the form, the JSON, and both side by side.
- [x] Mark the selected field in the JSON, and select the field at the cursor.
- [x] Scroll the form and the JSON together.
- [x] Collapse objects and lists in the JSON one by one.
- [x] Collapse all of them at once, in the form or in the JSON. The other side stays as it is.
- [x] One undo history for the form and the JSON.
- [x] Name the line to fix while the text is not JSON.
- [x] Colours for keys, texts, numbers, `true`, `false`, `null`, and comments.
- [x] Mark matching brackets.
- [x] Find and replace in the text.
- [x] Change the indentation to 2 or 4 spaces.
- [x] Minify, with a question first when that removes comments.

### 10. Platform

- [ ] Windows, macOS, and Linux.
- [x] macOS: Cmd+Q asks about unsaved changes.
- [x] macOS: Cmd+W closes the tab, not the window.
- [x] macOS: Cmd+Z undoes the last edit in Jastri, and the system Edit menu does not take it.
- [x] Own title bar with the window buttons. macOS keeps its system buttons.
- [x] File, Edit, View, and Help menus in the title bar.
- [x] List of all keyboard shortcuts, with a filter.
- [x] Window with the version and the system, to copy or to send with an issue.
- [x] Own menu for a right-click in a box for text. The one of the web view never shows.
- [x] Light and dark theme.
- [x] Choose the theme: as the system, light, or dark.
- [x] No web access.

## 0.2: folders and preferences

### Folders

- Open a folder as a workspace, with a file tree.
- Keep the settings of a folder in `.jastri/`, and offer to move its sidecars there.
- Share templates between the files of a folder.
- Search and replace across files, with a preview, as in VS Code.
- Select several fields and edit them together.
- Folder as a table: one row per file, one column per field.
- Watch open files for changes made outside the app.
- Open with Jastri from the file manager. Jastri does not take over `.json` files.

### Formatting

- "Format file" lays out the whole file again, line breaks included, as one undo step. Comments, numbers, and the order of keys stay.

### Preferences

- Preferences screen, opened from the File menu and with Ctrl+comma, as in VS Code.
- Change the shortcut of any command. A shortcut that is already taken is pointed out.
- Change single colours of the theme, as in VS Code.
- Text size.
- Indentation and line ending of a new file: 2 or 4 spaces. An opened file keeps its own.
- Format on save, off by default. It uses the indentation of the file.
- View that a file opens with: the form, the JSON, or both.
- Where field settings go: a sidecar, `.jastri/`, or not at all.
- Reset one preference, or all of them.
- Keep them in `preferences.json`, in the settings folder of the app.

## 0.3: movable panels

- Move the template, settings, and problems panels to the left, the right, or the bottom of the window.

## Backlog

- Links between files. The user marks which fields are links.
- Links between items: a field that holds the ID of an item in another list, picked from a list.
- Show what changed since the last Git commit.
- Compare two files and list missing keys, such as two translations.
- Custom layout, with the standard form as the default.
- Image, video, and audio fields, stored as a path or link. Preview for local files.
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

## Build order of 0.1

1. Clean app: starter code removed, permissions set, Tailwind theme, builds and tests on all three systems.
2. Document: JSON reader and writer, edits, undo.
3. Files: open, save, encodings, recent files, start screen.
4. Form: rows, objects, lists, add menu, long lists.
5. Sidecar.
6. Tabs, each with a close button.
7. Settings form and templates.
8. Problems, lock, search, JSON view, and replace.
9. Navigation panel, IDs, and dragging rows.
