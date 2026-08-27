# Jastri Features

Jastri edits JSON files through a form. The user fills in fields. The app writes plain JSON.

Target use: config files, small website content, and tool data kept as JSON.

## Core model

| Piece | File | Role |
| --- | --- | --- |
| Data | `content.json` | Plain JSON. The app adds no keys of its own. |
| Schema | `content.schema.json` | Field list, types, labels, order, UI hints. |
| Form | generated | Built from the schema when the file opens. |

The schema is a sidecar file next to the data. Data files stay usable by any other tool.

## 1. File I/O

- [ ] Open a `.json` file from disk.
- [ ] Save to the same path, and Save As to a new path.
- [ ] Keep key order on save.
- [ ] Keep values the schema does not describe.
- [ ] Keep number form where possible, so `1.0` does not become `1`.
- [ ] Set indent style (2 spaces, 4 spaces, tab).
- [ ] Detect a change made outside the app and offer to reload.
- [ ] Show an unsaved-change marker, and warn on close.
- [ ] Recent files list.

## 2. Schema

The schema file is a JSON Schema subset with `x-` UI hints. It sits beside the data file.

A user reaches a working form in three steps, cheapest first.

- [ ] Load `<name>.schema.json` from the data file directory.
- [ ] Build a schema from an existing JSON file by reading its types. No authoring needed.
- [ ] Tune one field in place from the form: label, description, widget, default, required.
- [ ] Save the schema as its own JSON file.
- [ ] Open a file with no schema, using the tree view.
- [ ] Keep schema keywords the app does not support.
- [ ] Store a schema version number for later migration.

Adding, removing, renaming, and reordering fields needs the full schema editor. That is v2.

## 3. Field types

One type maps to one editor widget.

- [ ] String, single line.
- [ ] Text, multi-line.
- [ ] Integer and decimal, with min, max, and step.
- [ ] Boolean toggle.
- [ ] Enum dropdown from a fixed list.
- [ ] Date and time picker, stored as ISO 8601.
- [ ] Colour swatch, stored as a hex string.
- [ ] Image path. See section 5.
- [ ] File path, picked by dialog, stored relative to the data file.
- [ ] Object, shown as a group that folds open and shut.
- [ ] Array, shown as rows with add, remove, and reorder.
- [ ] Array of objects, shown as repeated sub-forms.

## 4. Validation

- [ ] Check the type on each edit.
- [ ] Check required fields.
- [ ] Check number range, string length, and regex pattern.
- [ ] Show the error next to its field.
- [ ] List all errors in one panel.
- [ ] Block save while errors exist, with a manual override.
- [ ] Report file values that do not match the schema at load time.

## 5. Images

- [ ] Store the path only. Never write image bytes into the JSON.
- [ ] Show a thumbnail beside the field.
- [ ] Pick an image with a file dialog.
- [ ] Drop an image file onto the field.
- [ ] Resolve a relative path against the data file directory.
- [ ] Mark a missing or broken path.
- [ ] Read PNG, JPEG, WebP, and BMP.

## 6. Views

- [ ] Form view. This is the default.
- [ ] Tree view, for structure the form cannot show.
- [ ] Raw text view, read-only at first.
- [ ] Search fields by name or by value.
- [ ] Section navigation for large files.

## 7. Editing

- [ ] Undo and redo.
- [ ] Copy and paste a field value.
- [ ] Reset a field to its default.
- [ ] Move between fields with the keyboard.

## 8. Platform

- [ ] Windows, macOS, and Linux.
- [ ] Native AOT build on all three.
- [ ] Light theme and dark theme.
- [ ] Portable binary. No installer needed.

## Constraints

- Native AOT from the first release. There is no fallback. Every dependency must be AOT clean, or it does not go in.
- No reflection-based serialisation. All JSON uses the `System.Text.Json` DOM (`JsonNode`), which needs no reflection. The schema file is read the same way, so no source-generated context is needed.
- All XAML bindings compile. Every view sets `x:DataType`. No `ReflectionBinding`. No reflection-based view locator.
- No network access. The app runs local only.

## Not in scope for v1

- Keeping comments in JSON. Comments are read and dropped.
- The full schema editor. Adding, removing, renaming, and reordering fields.
- Full JSON Schema draft support.
- Server sync or multi-user editing.
- YAML and TOML.
- Git integration.
- A plugin system.

## Settled decisions

- Schema format: a JSON Schema subset with `x-` UI hints. The file format is JSON Schema. The in-app model is our own.
- Schema discovery: sidecar file only. The app adds no keys to the data file.

## Open decisions

1. Where a shared schema lives when many data files use one schema.

## Build order

0. AOT publish on all three platforms, with an empty window. This gates every later step.
1. Open, show as tree, save with no loss.
2. Schema load, form view, primitive types.
3. Guess a schema from an existing file.
4. Validation.
5. Arrays and nested objects.
6. Tune one field in place.
7. Images.
