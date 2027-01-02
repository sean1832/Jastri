# Jastri Architecture

Jastri is a desktop app that edits a JSON file through a form. Terms are defined in [GLOSSARY.md](../GLOSSARY.md).

## Principles

- The data file stays plain JSON. Jastri adds no keys to it.
- Only what the user changed differs in the saved file. Everything else stays character for character.
- Jastri never guesses what repeats. The user marks it.
- Adding is free. Structure is optional and comes after the data.
- No web access. The app works on local files only.

## Parts

```
src/lib/disk/         calls to Rust
src/lib/formula/      reads, calculates, and lays out formulas
src/lib/document/     data, edits, undo, templates, schema, checks
src/lib/code-editor/  text with colours, for the JSON view and formulas
src/lib/form/         rows, boxes, add menu
src/lib/json-view/    the file as text
src/lib/window/       title bar, tab bar, outline, panel, search, start screen
src/lib/controls/     button, menu, dialog, and other plain controls
src/lib/icons/        icons that Lucide lacks, one component each
src-tauri/            files, encodings
```

Imports go one way:

| Part | May import |
| --- | --- |
| `formula/` | nothing |
| `document/` | `formula/` |
| `disk/` | nothing |
| `icons/` | nothing |
| `controls/` | nothing |
| `code-editor/` | `document/`, `controls/` |
| `form/` | `formula/`, `document/`, `code-editor/`, `controls/`, `icons/` |
| `json-view/` | `document/`, `code-editor/`, `controls/` |
| `window/` | all of the above |

- `document/` is plain TypeScript. It imports no Svelte and no Tauri, so tests need no window.
- `disk/` is the only part that calls Rust.
- Only `document/` creates changed data. Undo and checks then cover every feature.

## Rust backend

Rust reads and writes text. It never parses the JSON of the user.

| Command | Job |
| --- | --- |
| `read_text_file` | Return the text, encoding, and stamp of a file |
| `write_text_file` | Write text safely, return the new stamp |
| `read_stamp` | Return the stamp of a file, to spot outside changes |
| `read_system_info` | Return the version of the system, the web view, and Tauri |
| `pick_screen_color` | Let the user pick a pixel of the screen, return its colour |
| `read_preview` | Return the bytes of an image, or tell whether a file is there |

- A stamp is the modified time and the size of a file.
- Every command for a file takes the path it works on. Rust remembers no current file.
- A write goes to a temporary file in the same folder, then replaces the target. A crash cannot leave half a file.
- A write creates the folders it needs.
- A write takes the stamp from the last read. When the file on disk differs, the write is refused and the user decides.
- The window asks for the stamp when it regains focus. Version 0.1 has no file watcher.
- Open and save dialogs come from the official Tauri dialog plugin.
- The clipboard plugin reads text for "Paste" in the menus, as a web page would ask the user first. Ctrl+C, Ctrl+X, and Ctrl+V use the events of the page.
- The recent file list, and the width and open state of the side panel and the navigation panel, are text files in the settings folder of the app. `disk/` reads and writes them with the same commands.

### Encoding

- UTF-8 is read with or without a byte order mark (hidden bytes that name the encoding). UTF-16 needs one.
- A file is saved in the encoding it was read with.
- Rust never changes line endings. The text holds them, so a file that mixes them stays mixed.
- A new file is UTF-8 with no byte order mark.
- Bytes that do not fit the encoding refuse the open. Characters are never replaced silently.

## The document

A document is one immutable record. An edit returns a new document and shares every unchanged part with the old one.

```ts
interface JastriDocument {
  readonly root: JsonValue;        // and the text around it
  readonly schema: Schema;         // what the sidecar holds
}

interface Schema {
  readonly rootShape: Shape;
  readonly templates: readonly Template[];
  readonly itemShapes: ReadonlyMap<number, Shape>;  // items of mixed lists, by id
  readonly isLocked: boolean;
}
```

- Every value holds an id. The id survives edits, so the form keeps open rows, selection, and focus.
- A number holds its text from the file, not a computed number. `1.0` and long ids stay exact.
- An object holds its fields in file order.
- A value, field, or item read from a file holds its original text and the text around it: spaces, line breaks, and comments.
- An edit is a function in `document/`: document in, new document out.
- A shape belongs to the keys that lead to its field. A rename moves it, a duplicate copies it, and it goes when the field is removed or changes to another type of JSON. Moving and typing leave it alone.
- All items of a list of one type share one shape. A setting made in one item, or in a field inside it, reaches every item. No template is needed.
- An item of a mixed list has a shape of its own, kept by the id of the item. Moving the item changes nothing.
- A shared shape stays while another item uses it, so removing, renaming, or retyping in one item leaves it alone. A field renamed in one item takes a copy along, so the last item to be renamed leaves the shape under the new key. The shape of the items themselves stays with the list, even when it is empty.
- A key is renamed with every letter that is typed. The name box holds the shape from before the first letter, as a key on the way may belong to another item with settings of its own.
- A component redraws only when the value it received is a different record.

### Item types

A list is a list of one type, a list of a template, or a mixed list. `["apple", { "name": "pear" }]` is mixed.

- A list that never got an item type takes the one that all its items have, or is mixed when they differ. `null` has no say, as it stands for a blank value. An empty list has no item type until its first item gives it one.
- Only the user makes a list of one type mixed, by picking Mixed. Each item then gets its own copy of the settings that they shared. Adding, pasting, dragging, or changing one item never does it, as few would notice.
- A text type counts as a type here. A list with a Colour and a Choice is mixed.
- The type belongs to the list, so an item of a list of one type cannot change its own. Each item of a mixed list can.
- A list keeps its item type in its settings when its last item is removed.
- A new item type converts every item, and those of the lists that share its settings. An item that cannot be converted starts blank, after a question.
- The settings of the items go with their old type, and so do the own settings of the items of a mixed list.
- A list of a template works like a list of one type.
- A list of one type converts a pasted or dragged value when nothing is lost, such as `5` to `"5"`, and says so. It refuses any other value. The message gives the reason, and its button makes the list mixed and adds the value. `item-fit.ts` decides this.
- A list that stops following a template keeps a copy of its settings, as long as the kind of the items stays. In one that becomes mixed, each item follows the template on its own.
- An item that does not fit is kept, such as after an edit by another program. It has a red type icon, which says what the item must be. Its menu changes the item to the type of the list, or makes the list mixed.
- An item type alone asks for no sidecar, as the items mostly tell it. It is saved once there is a sidecar. A mixed list whose items all have one type does ask, as it would open again as a list of that type. `sidecar-need.ts` decides this.

### Blank values

A blank value is a missing key where a template remembers the field, and `""` or `null` where nothing does.

| The user clears | Result |
| --- | --- |
| Text or Multiline | `""` |
| Any other primitive value, in an item that follows a template | The key is removed. The form still shows the empty field |
| Any other text type, elsewhere | `""`, so the value stays a text |
| Any other primitive value, elsewhere | `null`. A number with a min, a max, or integers only keeps its box |

- This happens on the edit, not on save. The JSON view always matches what will be saved.
- The row of a cleared field stays where it is, and its box keeps the focus.
- Filling the field again puts the key back in its old place, with its comments. Once its object was closed, it goes to its place in the template, without them.
- An extra field, a repeated key, and a value of another kind than in the template stay, as the template does not remember them. They become `""` or `null`.
- "Edit in every Dish..." clears in the same way. Replacing text with nothing never removes a key.
- In a very long object that does not show all its rows, a cleared field stays too, as it would have no row.
- A `null` or `""` read from the file stays until the user changes it.

### Undo

- History is a list of past documents and a list of undone ones.
- One visit to a box is one undo step, however much is typed.
- Adding a field and naming it is one undo step.
- Data, templates, and settings share one history.

### Reading and writing JSON

Jastri has its own JSON reader and writer. The browser reader changes number text, reorders keys that look like numbers, and drops the spacing.

- Reading a file and writing it with no edits gives the same text, character for character.
- An edit changes the text of the part it touches. The parts beside it keep their spacing, number text, and escapes.
- A new part uses the indentation and line ending of the file.
- A new part added to a list or object written on one line stays on that line.
- A repeated key is kept. A check reports it.
- A file with no edits is not written.

JSON has no comments, but some programs allow them in their files.

- A file with comments or trailing commas opens, and both are kept.
- The form does not show comments, and nothing in Jastri adds one.
- A comment belongs to the field or item it is beside or above. It moves with it, and is removed with it.

## The open file

`OpenFile` holds one document, its history, its path, and what its tab shows: open rows, selection, scroll position, and messages.

- It is passed to components as a prop. There is no global current file.
- A new file has no path until its first save. Until then it is called `Untitled-1`, with the lowest free number.
- A file is unsaved while its data or settings are not the ones last read or written. Undoing back to that one clears the mark.
- Closing the file or the window asks first when the file is unsaved. Opening another file adds a tab and asks nothing.
- When another program changed the file, a notice offers to reload it. A save then asks before it overwrites.
- When the file was moved or deleted, a save puts it back.

### Title bar

Jastri draws its own title bar, as VS Code does.

- Windows and Linux: `decorations` is off in `tauri.conf.json`, and `TitleBar` draws the window buttons.
- macOS: `tauri.macos.conf.json` keeps the system buttons and lays them over the bar. Tauri replaces the whole `windows` list with the one in that file, so a change to the window size goes in both files.
- The window is created hidden. `window_start.rs` gives it the theme the user picked and the frame colour of that theme, then shows it, as an empty web view is white. The two colours in `window_theme.rs` match `frame` in `app.css`.
- `data-tauri-drag-region` marks what moves the window. It does not reach child elements.
- The close button takes the same way as Alt+F4, so unsaved files are asked about.
- A dialog overlay starts below the bar. The window can be moved, minimised, and closed while a question is open.
- `title-bar-menus.ts` lists what the menus hold. Their items run the same commands as the shortcuts.
- The View menu holds the form, the JSON, or both, then the three panels, then the theme. A check mark shows what is on. The start screen shows no file and no panels, so only the theme works there.
- "Keyboard shortcuts" in the Help menu lists all keys, with a box to filter them. The commands come from the table in `controls/shortcuts.ts`. `shortcut-list.ts` adds the keys that never change: the arrow keys, Enter, Escape, Delete, cut, copy, paste, and exit.
- That table has one line for each command, with its keys. Key presses, menus, tooltips, and the list all read it, so a shortcut changes in one place. A command works in one of four places: everywhere, on the selected row, in the search bar, or in the JSON.
- A press must match the keys exactly, so Shift+F2 does not rename. A sign such as a full stop may come with Shift, as some keyboards need it.
- "About Jastri" in the Help menu shows the version of the app and the system, and copies both as text. "Report an issue" opens the form for a bug report on GitHub with the same text in its "System" field. It finds the form by the name of its file, `bug_report.yml`. The user reads and sends it there, so the app itself still sends nothing.
- The settings folder shows in the window but is not copied, as its path often holds the name of the user and an issue is public.
- No file shortcut works while one of these two windows is open, as they cover the file.
- Closing a menu puts the focus back where it was, then runs the picked item.
- `MenuBar` and `Menu` draw their entries with `MenuEntries`.
- A submenu opens on the right, or on the left when the right has no room. Its own submenus open on the side it ended on, away from the menu.
- The menu of the web view, with Back and Reload, never shows. `TextMenu` has Undo, Redo, Cut, Copy, Paste, and Select all for every box for text and for the JSON.
- `TextMenu` leaves the focus in the box, which no menu of Bits UI does. Without the focus, a box would take a half-typed name, close its popover, and hide the selected text.
- Undo and Redo of `TextMenu` send the key press of the shortcut, so each box keeps its own rule for undo.
- The GitHub page opens in the browser.

### Tabs

`Tabs` holds the open files and the one on screen. They work as in VS Code.

- A file opens in a new tab, right of the current one. A file that is already open shows its tab instead.
- The start screen shows while no tab does. The tabs stay.
- Ctrl+Tab goes to the tab used before, and on to older ones while Ctrl is held. Ctrl+PageUp and Ctrl+PageDown go left and right.
- Files with the same name also show the folder that tells them apart.
- Tabs keep the width of their name up to a limit. When they do not fit, the bar scrolls. The tab on screen stays in sight when the bar gets narrower.
- A button at the end of the bar lists the tabs that are out of sight or cut off, and shows only while there are some. A line sets those at the left end apart from those at the right end. A click shows the tab. The cross or Delete closes it, and the list stays open for the next one. An unsaved file closes the list first, as a question follows.
- Dragging a tab moves it in the bar. A see-through copy of the tab follows the pointer, and the other tabs slide aside to leave a slot where it will land, as rows do. Near either end, the bar scrolls. Escape cancels, and all other keys wait until the drag ends.
- Ctrl+Shift+PageUp and Ctrl+Shift+PageDown move the tab on screen by one place. It stops at both ends, and the bar scrolls along.
- The dragged tab goes on screen when it starts to move. A press alone does not show it, as a text box takes what was typed only when it loses the focus.
- `TabList` follows the pointer itself, as `RowDrag` does. The order of the tabs lasts until the window closes.
- Closing a tab shows the one used before it. Closing the last one shows the start screen.
- Closing the window asks one question for all unsaved files. "Save all" stops at the first file that is not saved.
- Only the form on screen is drawn. Going back to a tab draws it again, in the state that `OpenFile` holds.
- A list that showed more rows than at first starts again with its first rows.
- Save As does not replace a file that is open in another tab. Two tabs would then overwrite each other.
- Changes by other programs are looked for in the tab on screen, when the window regains focus and when the tab is shown.

## Templates

- A user makes a template from any object or list. The data does not change.
- "Make template..." in the menu of an object or list asks for a name. The object or list then follows the template. For an item of a list of objects or of lists, the whole list does.
- A template starts blank: texts and lists are empty, numbers are 0, and booleans are false. It remembers the item type of each list in it, unless the items it was made from differ there.
- Every menu of item types offers the templates, and every Add menu does too. They are under one entry, "Templates", so the menu stays short with many of them.
- A list that takes a template as its item type keeps its data. An item of another kind that cannot be converted starts as a copy of the template, after a question.
- A list whose item type is a template follows it, with all its items. A field and an item of a mixed list follow a template on their own. Settings and checks come from the template and reach everything that follows it.
- A new item is a copy of the template, with its default values. A field with no default starts blank.
- Changing a template never changes existing values.
- A primitive value that an item lacks shows as an empty field, "Not set". A structured value or a null that it lacks is offered with a button.
- A missing field shows where it would be added: after the field before it in the template and any extra fields that follow that one, else before the next one that the item has. The file gets it on the first edit.
- An item may hold extra fields. They are marked, not refused.
- An item with extra fields has a button that adds them to the template, such as "Update Dish". The menu of an extra field adds that one alone. They go in blank, beside the same fields as in the item. No value changes, and the other items then lack them.
- After that, a message says how many copies lack the new fields. "Fill in" opens the first of them in every copy. The message goes by itself, as a missing field is not a problem.
- "Edit in every Dish..." in the menu of a field opens a dialog with that field of every copy, wherever the copy is. It offers each field that one box can hold: texts, numbers, and booleans, those in objects included.
- "Only not set" lists the copies that lacked the field when it was turned on. A row then stays while the user fills it in.
- "Apply all" gives every copy the same new value, as one undo step. With "Only not set", it adds the field to the copies that lack it and replaces no value.
- After that, the dialog says how many copies were updated and how many values were replaced, with a button to undo it. The message goes with the next edit.
- A unique field has no "Apply all", as the same value in every copy would be a problem.
- A copy with an object or a list in the place of the field keeps it.
- A copy gets the objects around the field too. The other fields in them stay missing.
- The template never loses a field this way. A renamed field is added under its new name, and the old one stays.
- All of this holds for every object that follows a template, and for the objects inside it. An object inside may follow another template, which then counts for it.
- A template added to an object or a mixed list is copied. The copy follows the template on its own.
- The link belongs to the place, as settings do. A rename moves it, a duplicate copies it, and it goes when the field is removed or changes its type.
- "Detach from template" removes the link. The object or list keeps a copy of the settings. A list of a template detaches as a whole, not one item alone.
- "Attach to Dish" sets the link again. The menu offers it for an object or list that fits the template: its fields are all in the template, with the same kinds, in any order. It may lack some, but not all. An extra field or a value of another kind does not fit. With several such templates it lists them, those without a missing field first. The settings of the template replace the ones of the object or list, and no value changes.
- An item of a list of one type attaches with its whole list, so the menu offers it only when all items fit. An item of a mixed list follows on its own. Once all items of the list do, the list follows the template.
- "Find matches" on the page of a template lists every object and list of the file that fits it and follows no template. The ones that lack fields start without a tick, as they may be something else. The ticked ones attach as one undo step. This runs in short slices, so the window never freezes. Past the first slice the dialog shows the progress, and Cancel leaves the file as it was.
- Values that share their settings are one match there, such as all items of a list, or one field in every item. They are left out when one of them does not fit, except that the items of a list are then offered one by one. The values inside a match are not looked at.
- A link has no effect while its template is gone, or while the place holds another kind of value.
- Several lists and fields may follow one template. A setting made in one of them, or in a field inside it, then reaches all of them.
- The template takes over the settings that the items of the list shared. From then on they belong to the template and reach every list that follows it.

A template opens on a page of its own, in the tab of its file.

- A click on the tag of a template opens it. So does "Edit Dish" in the menu of a row that follows it, or whose items do. The navigation panel opens any template, also one that nothing follows.
- The page is the same form with the default values of the template. `buildTemplatePage` shows a template as a document, and `editTemplatePage` writes an edit of it back. No edit needs to know about pages.
- A list in a template starts empty in a new copy, so the page has no Add button for items.
- `OpenFile` keeps the selected row and the scroll position of each page. An undo that removes the template on screen goes back to the data.
- A rename, a move to another object, or a removal of a field asks whether the copies get it too, when some have the field. The answer and the change are one undo step. A copy that has the new name already is left alone, and so is one without the object that the field moves to.
- A renamed template keeps its key, so nothing loses its link.
- Deleting a template changes no value. Everything that followed it keeps a copy of the settings. There is no question, as undo brings the template back.

### Navigation panel

A panel at the left holds the outline of the page on screen, and below it every template of the file. The left side shows what the file has, and the right side shows the settings of the selected field.

- A button in the title bar and Ctrl+B open and close the panel, as in VS Code. Its width and open state are kept like those of the side panel.
- The outline and the templates each have a header that opens and closes them, as the views in the side bar of VS Code. The closed ones are stored with the width of the panel, so they are the same for every file and after a restart. The parts move for 150 ms, or at once when the system asks for less motion.
- The templates take the height they need, up to two fifths of the panel. The outline takes the rest. Dragging the line between the two gives the templates a fixed height instead, which is stored with the width of the panel. A closed part takes the height of its header, and closing the outline gives its room to the templates. Each part scrolls on its own, below its header.
- Escape gives the focus back to the form.
- While the text in the JSON view is a draft, the panel is dimmed and cannot be used.
- The panel belongs to `window/` and gets its place from `App.svelte`, not from `DocumentForm`. The file tree of 0.2 goes in the same place, and panels that can move need all places at that level.

The outline:

- It lists objects and lists only, with the names and counts that they have in the form. On the page of a template it lists those of the template.
- A click opens the object or list in the form and brings its heading to the top. With only the JSON on screen, the form comes back beside it.
- What is open in the outline is kept apart from the form, so looking around in one changes nothing in the other. It is not saved.
- The mark follows the selected row, not the scroll position. When the row has no line on screen, the closest object or list around it gets the mark.
- An object or list shows its first 200 lines, then "Show more" adds 200, as a long list in the form does.
- The arrow keys work as in the file tree of VS Code, and Enter does the same as a click.
- `buildOutline` makes the lines from the document. It goes into open lines only, so the size of a closed list hardly matters.

The templates:

- A click on a template opens its page, as a click on its tag does. The template on screen is marked. With only the JSON on screen, the form comes back beside it.
- "New template" turns into a box for the name, as a new file does in VS Code. Enter opens the page of the new template. Escape, or leaving the box, makes none. It starts as an empty object, and fields are added there as in the data. The data does not change.
- A right-click offers Rename (F2), Find matches, and Delete (Del). Rename goes to the name box on the page of the template, and Find matches opens its dialog over that page. Delete does the same as on the page, and undo takes it back.
- While the structure is locked, the list shows but nothing in it can be opened or changed.

## Sidecar

Templates and settings of a file are saved in a sidecar, a second file beside it. The data file stays plain JSON.

```
data/
  menu.json
  menu.json.jastri     templates and settings of menu.json
```

- The sidecar is read with the data file, on open and on reload. A reload that finds none keeps the settings on screen.
- The name does not end in `.json`. A program that loads every JSON file in a folder then never loads it as data.
- The first save that has templates or settings to keep asks one short question: "Save field settings in menu.json.jastri?" The answers are Cancel, Don't save, and Save.
- A sidecar that another program wrote since the last read is replaced only after a question.
- After "Don't save", Jastri does not ask again until the file closes.
- With nothing to keep, Jastri asks nothing and creates nothing. With a sidecar already there, it saves without asking.
- A file with changed settings is unsaved, unless the user chose not to save them.
- A sidecar that cannot be read never stops the data from opening. A notice says so, and Jastri asks before it replaces the sidecar.
- Save As writes a sidecar beside the new file.
- A file that Save As replaces may have left a sidecar. When its settings differ from those on screen, Jastri asks before it overwrites it.
- When another program changed the sidecar, a notice offers to reload it. This replaces the settings and leaves the data alone.
- When the sidecar was moved or deleted, a save puts it back.
- A data file moved or renamed outside Jastri needs its sidecar moved with it.
- The sidecar is safe to commit. Personal data, such as recent files, stays in the settings folder of the app.

### Items of a mixed list

An item has no key, so its settings need another way back to it. The sidecar names each item that has settings by its path, and holds a hash of its content:

```json
"x-items": [
  { "x-path": "/tags/2", "x-hash": "0c3a51f0b2d94e", "x-input": "color" }
]
```

On open and on reload, Jastri looks for the item of each entry:

1. The item at the path has the same hash. It gets the settings.
2. It has another hash. Jastri looks for the hash in the same list, and in the lists like it, such as the tags of every dish. One match gets the settings, as another program moved it.
3. No item matches, or several equal ones do. The settings are left out, and the item shows as its basic type. A notice names the list. Nothing is guessed, and the data does not change.

- The path is a JSON Pointer (RFC 6901). It counts items from 0.
- The hash leaves out all that a program may change when it writes the file again: spacing, comments, the order of keys, and number format such as `1.0`. The key of the list is not part of it.
- The hash is cyrb53, which gives 53 bits. CRC-32 is too short: in a list of 20,000 items, two would share a hash about 1 time in 20. MD5 and SHA-256 cost more and add nothing, as this is not security.
- Only items with settings are hashed on save and on open. The rest of a list is hashed only when an item is not where it was. Typing hashes nothing.
- The sidecar is written with every save of changed data while an item has own settings, as the hashes change with the data.
- Settings that were left out stay in the sidecar until the next time it is saved.
- A list whose key another program renamed loses these settings, like any other field that it renames.
- Lists of one type need none of this, since their items share one shape.

### Project folder, from 0.2

Opening a folder makes it a project. Its settings go into `.jastri/` in that folder, and its files share templates. Jastri never creates `.jastri/` for a single file.

```
my-site/
  .jastri/
    templates.json                templates, shared by every file in the project
    schemas/
      data/menu.json.jastri       settings of data/menu.json
  data/
    menu.json
```

- A folder that holds sidecars offers to move them into `.jastri/`.
- A changed template does not rewrite other files. They show the change when they are next opened.

## Schema files

A sidecar is a schema file: JSON in a subset of JSON Schema 2020-12, so other tools can read it. The files in `.jastri/` are too.

| Jastri | JSON Schema |
| --- | --- |
| Template | `$defs` |
| Template name | `title` |
| New item of a template, with its default values | `default`, holding all fields |
| Item type of a list | `items`, with `type`, such as `["string", "null"]` |
| Mixed list | `items: true` |
| Own settings of an item | entry in `x-items`, with `x-path` and `x-hash` |
| Template as the item type | `items`, with `$ref` |
| Field or own item that follows a template | `$ref` |
| Settings shared by every item | `items`, holding the settings |
| Description | `description` |
| Options of a Choice | `enum` |
| Min, Max | `minimum`, `maximum` |
| Integer only | `multipleOf: 1` |
| Slider | `x-input: slider` |
| Step | `x-step` |
| Required | key in `required` of the object |
| ID as a UUID with hyphens | `format: uuid` |
| ID in any other style than UUID v4 with hyphens | `x-id-format`: `uuid-v4`, `uuid-v7`, `ulid`, or `nano-id` |
| UUID without hyphens | `x-hyphens: false` |
| Unique | `x-unique: true` |
| Multiline, Date and time, Colour, URL, File path, Choice | `x-input: multiline`, `x-input: date-time`, `x-input: color`, `x-input: url`, `x-input: file-path`, `x-input: choice` |
| Full instead of relative file paths | `x-path-style: full` |
| Item title | `x-title: true` |
| Lock | `x-locked: true` |

- The `default` of a template tells which fields an item has, their types, and their order. A definition without one is from another tool, and is kept and not used.
- A template keeps its `$defs` key when renamed, so references from other files still work.
- A list whose template is gone takes any type, and the form says so.
- A schema file is written only when it changed.
- The data file is written first. A problem with the sidecar then never stops the data from being saved.
- `document/schema.ts` turns schema files into shapes and back. Nothing else knows JSON Schema.
- Jastri writes every schema file in the same layout, without comments. A small change then gives a small difference in Git.
- Jastri writes a `type` only for the items of a list. A field may hold any type of JSON.
- That `type` allows `null` too, as a cleared number is `null`.
- A required field gets no `minLength`, as Jastri does not write which fields are texts. Other tools then only check that its key is there.
- Keywords outside the table are ignored and kept.
- A kept keyword belongs to its shape, so it follows a rename and goes when the field is removed.
- An `x-input` that Jastri does not know, such as one from a newer version, is kept until the user picks a text type or a slider.
- The lock prevents mistakes. It is not security.
- A button at the right end of the tab bar turns the lock on and off, as one undo step. Buttons that act on the file on screen go there, as the editor actions of VS Code. A locked file has a lock icon in its tab.
- The lock is a setting like any other, so a locked file gets a sidecar.
- The lock fixes fields. Values stay free, and so do the items of a list.
- A locked object takes the missing fields of its template, as they belong to its structure.
- A locked list takes new and pasted items of its item type. A mixed list and one without an item type take none, but the items can be duplicated, moved, and removed.
- No new object is offered in a list of objects without a template, as it could not get any fields.
- A locked number cannot be cleared to `null` where its settings do not say that it is a number. The old number comes back.
- In a locked file the side panel shows the name, type, and description of a field as text. Its value keeps a box.
- A template cannot be opened while the file is locked, as its page is only for changing it. A page on screen makes way for the data.
- What the lock stops is hidden from the form. A shortcut that it stops shows a short message.
- `document/lock.ts` holds the rules for lists.

## Checks

- A check takes a value and its shape, and returns one message or none.
- Checks run on open and after every edit. The list of problems waits for a pause in typing.
- A problem never changes the value by itself. The message of a number that does not fit offers the closest one that does, such as "Set to 50".
- A problem never blocks typing or saving. The title bar shows how many there are.
- `checkValue` serves both the box and the list of problems, so the two never disagree.
- A repeat of a unique value only shows when all items are compared. The list of problems finds it, and the box takes the message from there, so it shows after a pause in typing.
- A blank field is a problem only when it is required. `false`, 0, and an empty object or list are not blank.
- The default values of a template are not in the data, so the list leaves them out. A required field may be blank there.
- A problem names its field by key and shows the path to its object, such as `menu > dishes[4]`. Items are counted from 0 there, as in code. Choosing it opens the field.

## File paths

A File path is a text type for the path of any file. What the form shows depends on the file, so a new kind of preview changes no saved file.

- A relative path starts at the folder of the JSON file and has `/` on every system, so the folder can be moved or shared.
- A picked file gets a full path when no relative one exists: on another drive, or while the JSON file was never saved.
- A text that becomes a File path sets the field to Relative or Full. In a list, the first path counts.
- Another choice of Relative or Full rewrites the paths in the field as one undo step. Inside a list, it reaches every item. A path that cannot be rewritten stays.
- Save As to a folder where relative paths would lead elsewhere asks whether to update them, also those in templates. The update is an undo step of its own.
- `document/file-path-text.ts` reads and writes one path. `document/file-paths.ts` rewrites those of a document.
- The button in the box shows the file in Explorer, Finder, or the file manager of Linux. Jastri never opens the file, as a JSON file from someone else could then start a program.

### Preview

- An image shows tiny inside its box: PNG, JPEG, GIF, WebP, BMP, ICO, or SVG, up to 20 MB. Any other file shows an icon there. The row stays one line high, so a list of images is easy to scan.
- Pointing at the tiny image shows it large, with its dimensions and the size of the file. A click keeps the large one open.
- `read_preview` reads the image, and refuses a network path and a file above the limit. The content security policy allows the image as a `blob:`, which only the app itself can make.
- An image is read while its row is in view, so a long list does not hold all of them. It is read again when the window regains the focus, as the file may have changed.
- A network path gets no preview. Windows would connect to that computer as soon as the form shows the path, and could send the sign-in details of the user. Jastri does not check whether the file exists either.
- A file in the same shared folder as the JSON file is previewed, as the user already opened that folder. This holds for a relative and a full path.

A message below the box says why there is no preview. The path itself stays as typed:

| Case | Message |
| --- | --- |
| Missing file | No file at D:\site\images\cup.png. |
| Folder | This is the path of a folder, not of a file. |
| No permission | Your system does not let Jastri read this file. |
| Network path | No preview, as this file is on another computer (server). Jastri only connects to it when you click "Show in Explorer". |
| Too large | No preview, as this image is larger than 20 MB. |
| Damaged image | No preview, as this file could not be read as an image. |
| Any other failure | No preview, as your system could not read this file. |
| Relative path, JSON file never saved | Save the JSON file first. This path starts at its folder. |

- The first three are marked as something to fix. The others are notes in grey, as the path may be right.
- A missing file shows the full path that Jastri looked for, so a wrong folder is easy to spot.
- The messages are not in the list of problems. `document/` checks the data alone and cannot see the disk.
- On macOS the button is called "Show in Finder", and on Linux "Show in file manager". The message names it in the same way.

## Formulas, from 0.1.2

A formula is a setting of a number or a boolean. The data file holds the result, a plain value, and the sidecar holds the formula on one line:

```json
"total": { "x-formula": "{unit-price} * quantity" }
```

Another program then reads the data as before. A version of Jastri that does not know `x-formula` keeps it.

### Parts of a formula

The language is a folder of its own. Like `document/`, it is plain TypeScript, and it imports nothing. It gets the fields and their values, and gives back results or mistakes. It knows no JSON files, sidecars, or templates.

| Part | Job | New imports |
| --- | --- | --- |
| `formula/` | Read, check, and calculate a formula, find circles, lay it out, and tell what can come next | nothing |
| `code-editor/` | CodeMirror in a shadow root, with the colours and the undo steps that the formula editor and the JSON view share | `document/`, `controls/` |
| `document/` | Say when a result changes, undo, problems, renames, and the sidecar | `formula/` |
| `form/` | The formula editor, and the formula beside its result | `formula/`, `code-editor/` |
| `json-view/` | As before, without its own setup of CodeMirror | `code-editor/` |

Each function is one entry in `formula/functions.ts`, with its parameters, their types, its description, an example, and its calculation. The parser, the messages, the list of choices, and the hints all read that entry, so a new function changes no other file. An aggregate function, such as `sum`, is an entry there too, with its calculation over the values of a list. `if` is a part of the language instead, as it calculates only the result that it takes.

`formula/` becomes a package when a second program needs it, such as a command that updates results without the window. Until then, a package only adds a build and a version to keep.

### Language

A formula is one expression. It has no variables, loops, or functions of the user, so it always ends.

| Part | Form |
| --- | --- |
| Field of the same object | `quantity`, or `{unit-price}` when the key is not a plain word |
| Field inside an object, at any depth | `size.width`, `order.size.width` |
| Field of every item, in a function for lists | `lines.total`, `order.lines.total` |
| List of numbers, in a function for lists | `scores` |
| Field of one item, found by its values | `lines[name: "Coffee"].price`, `lines[name: "Tea", size: "L"].price` |
| Field of one item, or an item, by its index | `lines[0].price`, `scores[1]` |
| Text | `"paid"` or `'paid'` |
| Number, boolean | `12.5`, `true`, `false` |
| Function of a number | `sqrt(number)`, `round(number, decimals)` |
| Function for a list | `sum`, `count`, `min`, `max`, `average` |
| Condition | `if(condition, result, condition, result, else)` |

Operators, from the first to the last that is calculated:

1. `^`, from right to left
2. `-` before a value
3. `*` and `/`
4. `+` and `-`
5. `<`, `<=`, `>`, `>=`, `==`, and `!=`
6. `not`
7. `and`
8. `or`

- A text is in double quotes, as in JSON and Excel, or in single ones. That quote inside is written twice. People type texts by hand, so the usual quotes are for them.
- A key that is not a plain word is in braces, as in Airtable. A `}` inside is written twice. The editor adds the braces to a name from its list.
- Square brackets are for one item of a list, and not for a key, as `[4]` is an index in most languages.
- The keys `self`, `and`, `or`, `not`, `true`, `false`, `null`, `parent`, and `root` always need braces, so `{root} * 2` uses a field named `root`. The last three have no use yet. `null` is kept free for a test for a blank field, and the other two for fields further out. A function name is a function only before a parenthesis, so a field may be named `sum`.
- `-2 ^ 2` is -4 and `2 ^ 3 ^ 2` is 512, as in mathematics and most programming languages. Excel gives 4 and 64.
- `round` moves halves away from zero, as Excel does.
- A result has 15 significant digits, so `0.1 + 0.2` gives `0.3`.
- `if` calculates only the result that it takes, so `if(quantity == 0, 0, total / quantity)` never divides by zero. All its results have the same type, also those that it does not take.
- `and` and `or` stop as soon as the answer is known, so `quantity != 0 and total / quantity > 3` never divides by zero. A wrong name or type in the rest is still a mistake, as it is one with any values.
- Two texts are equal only when every character is, as in JSON. `"Paid" == "paid"` is false.
- Two numbers are rounded to 15 digits before a comparison, as results are, so `0.1 + 0.2 == 0.3` is true.
- Only values of the same type can be compared. A number beside a text is a mistake, and not false, as the user meant something else. So is a blank field.
- `1 < size < 5` is a mistake, with `1 < size and size < 5` as the way to write it.
- An `if` without an else gives a blank. Inside a calculation or a comparison it needs the else, also while its condition is true. The formula would otherwise stop working when a value changes.
- A function for lists takes a whole calculation and works it out once for each item, as in `sum(lines.price * lines.quantity)`. `lines.price` is then the price of that item, and a plain name such as `budget` is still a field beside the list. All lists in one function must be the same one, as the items of two lists do not belong together.
- An `if` directly in a function for lists needs no else, as blanks are left out. `sum(if(lines.status == "paid", lines.price))` adds up the paid items, so a condition needs no syntax of its own.
- A function for lists cannot be inside another one, such as `sum(lines.price / max(lines.price))`. The inner one would go through the whole list for each item. Its result can be a field of its own.
- `count` takes values of any type, and a whole list, as in `count(lines)`. True and false are a mistake, as `count(lines.isPaid)` would count the false ones too. `count(if(lines.isPaid, 1))` counts the paid items.
- There is no loop. A formula on a field of an item already applies to every item, and a loop would need variables and give a list of values.
- Functions for lists leave out an item when a value that the calculation needs is blank or not there, so a new item that is not filled in yet does no harm. A field that no item has is a mistake, as its name is wrong. Without any item left, `sum` and `count` give 0, and `average`, `min`, and `max` are a mistake.
- A name starts at the object of the formula, and not at the root. From the root, `lines.price` in an item would be the price of that item, while `sum(lines.price)` beside the list is that of every item. The same text would mean two things. A template is used in several places, so no path from the root fits all its copies.
- A dot goes inside. Each key has its own braces, as in `size.{unit-price}`, while `{size.width}` is one key with a dot in it.
- `lines.total` outside a function for lists is a mistake, as it is many values. So are `self.width` and a list inside a list, such as `sum(orders.lines.total)`.
- A formula cannot use the fields around its object or its list yet. Later, `parent.taxRate` can be one level out and `root.taxRate` the top of the file. Formulas of several objects can then form a circle, so the order of calculation must cover the whole file first.
- An item is named by its values or by its index. "One item of a list" below has the rules.

### Changes to the language

Files hold formulas, so a released formula must keep its result:

- What a formula means never changes. Another meaning gets another name.
- What is a mistake can get a meaning later, as no formula uses it. When in doubt, a new part of the language is strict.
- A new feature is a function or an operator made of signs, and never a new plain word. A word may be the name of a field, while a function name counts only before a parenthesis.
- Formulas have no version number. If a change must break these rules, the new formulas get another keyword than `x-formula`. An older Jastri keeps a keyword that it does not know, and cannot calculate it in the wrong way.

### Results

- An edit in the form updates the formulas that use the changed field, also through other formulas. It is one undo step with the edit.
- Opening a file and editing its JSON change no result. One that does not fit its formula is a problem, with "Set to 12".
- A formula with a mistake keeps its old result, and the mistake is a problem.
- A formula uses the values in the file, also where another formula should have given a different one. Each mistake is then listed once, at the field that has it, and not at every field after it.
- A new object, such as a new or pasted item, gets all its results, as every field in it is new.
- A blank result is `null` in the file, also in a copy of a template. There, a number that the user clears leaves the file. With a blank result, its row would go too, and with it the formula that is being typed.
- A result replaces only a value of its own type or a blank one. A formula that gives true or false for a number is a mistake. A text that another program wrote there stays, and is a problem.
- `document/results.ts` compares the document before and after each edit, and looks only into what changed. Undo and the JSON view do not call it.
- Each field is calculated once, after the fields that it uses. Without this, 30 formulas that each use the one before twice take hours.
- Tarjan's algorithm gives that order and finds the circles in one pass. It uses a stack of its own, as recursion overflows on a long chain of formulas.
- The formulas inside an object come before those around it. A formula cannot look outwards, so a circle only forms between the fields of one object.
- A formula with `size.width` is calculated again when the value at that path changes, and not for every edit inside `size`. For `lines.price`, that is the price of any item, or the number of items.
- A mistake that only some items have names the first one, such as "In lines[2], 'lines.price' must be a number."
- A rename of a field changes its name in the formulas too, in the same undo step. Formulas around its object follow, also into a copy of a template. Items share their formulas, so there it changes once no item has the old name. `document/formula-renames.ts` finds these formulas in one pass.

### One item of a list

A formula can use one item of a list in two ways:

| Form | Meaning |
| --- | --- |
| `lines[name: "Coffee"].price` | Lookup: the item with this value, wherever it is |
| `lines[0].price` | Index: the item that is there now, whichever it is |

- The formula has all that it takes to find the item. A link behind the text was tried in a prototype and dropped: it needed a hash in the sidecar, got lost when another program changed the item, and had no meaning in a template.
- A lookup compares as `==` does. Its value is a text, a number, a boolean, or a field beside the list: `lines[name: drink]` finds the item that the field `drink` names. The name before the colon is always a field of the items.
- A lookup must match exactly one item. None or several are a mistake, as the first one would be a guess. A second field after a comma tells two items apart, as in `lines[name: "Tea", size: "L"]`.
- An index counts from 0, as in JSON and most programming languages. It does not follow an item that moves. An index that is not there, or below 0, is a mistake.
- The form shows the same index for an item without a text, such as `[0]`, and so do the problems. The same item must not have two numbers in Jastri.
- The item may hold more objects and lists, as in `orders[0].lines[0].price`, and a function for lists can use one of them: `sum(orders[0].lines.price)`. One item can also be used inside a function for lists, where it is the same one for every item of the other list.
- While the user changes a text in the form that a lookup finds its item by, the lookup changes along, in the same undo step. Else a rename would break the formula. A formula that items or a template share stays as it is, as the other copies still have the old text. So does any formula when the value changes in the JSON view or in another program.
- The lookups that change along are found when the user enters the box, and not for every letter. On the way from "Tea" to "Teapot", another item may have the same text.
- After a mistake, the old result stays, as for any formula. A button below the box opens the list to pick another item.
- The list in the editor inserts a lookup when the first texts of the items, taken together, tell all of them apart, and an index otherwise. A text that only this item has is not enough: a status such as "open" may be there once by accident. Numbers are left out, as a price changes too often, but the user can type a lookup with one.

### Rename from a formula

F2 in the formula box renames the field at the cursor, as it does for the selected row of the form.

- A small box with the key opens at the name, and tells how many fields get the new key. Enter renames. Esc and a click elsewhere leave everything as it was.
- The field gets the new key in the data, its settings, and every formula that uses it, in one undo step.
- In a list, the field gets the new key in every item that has it, as `lines.price` stands for all of them, and so does the name before the colon of a lookup. A rename in the form reaches only the one item.
- A field of a template gets the new key in every copy and in the template, as they share the formulas too. On the page of the template, the app asks about the copies, as after every rename there.
- `self` renames the field with the formula. A function, a text, and a number have no name to change, so F2 does nothing there.
- A key that the object has already is refused with a message, as two fields would become one. In a list or a template, no object with the field may have it.
- A locked file shows no formula box, so it needs no message about a rename.

### Calculate once

A formula cannot use its own result. Each calculation would start from the last one, so `sqrt(size)` would turn 16 into 4, then 2, then 1.41. To change a number once, the user types a calculation in its box:

- Enter or Tab keeps the result as a plain number. Leaving the box by a click brings the old number back, as for any text that is no number.
- `self` stands for the number in the box, as an item of a list has no name. The name of the field works too, and so do the other fields of its object, with the numbers that they have then. A field named `self` needs braces, as the keys `and` and `or` do.
- The Formula box does the same with Enter when the formula uses its own field, as such a formula can never be saved. Leaving the box changes nothing, and the formula stays as a problem. A number never changes without a key or a click that asks for it.
- A formula for several fields, such as one of every item, cannot do this. One press would change numbers that are not on screen.
- A formula on the way to one with its own field may already have a result, such as `discount` in `discount + quantity`. The old number comes back once the formula names its own field.
- A box changes the document on every key, so `12` on the way to `12 * self` is in the file for a moment. The first character that makes it a calculation puts the old number back. All of it is one undo step.
- `formula/calculate-once.ts` uses the same parser and functions as a formula.

### Limits

- A formula has at most 10 levels of parentheses and 2,000 characters on one line. Square brackets count as a level too. The cases of one `if` are one level. A formula over a limit is kept, and not calculated.
- A chain of formulas has no limit.
- A formula is never passed to `eval` or made into code. It can only calculate.

### Formula editor

- The sidecar keeps one line, and the editor lays it out the same way each time. Line breaks of the user are not kept, as the settings of a file must not differ by layout.
- A click in the form always selects the row. Putting the clicked field in the formula was tried in a prototype and dropped, as a user who only wants another row would change the formula by accident.
- The formula is the last setting and its box starts with three lines. It is the only setting that grows while the user types, so it pushes no other one down. The slider settings above it stay in place while there is a formula. Without them, the box would move up on the first letter. It is never collapsed, as it decides the value of its field.
- The list of fields leaves out those that would make a circle.
- The editor has no undo history of its own, as in the JSON view.
- The width of the box sets the length of a line. What the user types stays as typed until the focus leaves the box.
- A mistake holds the numbers of its first and last token, and no offsets. It then fits the one line in the sidecar and the lines on screen.
- Every mistake that does not follow from another one shows at once, such as two unknown fields. A part with a mistake has no number, so nothing is said about what is calculated from it. A formula that cannot be read has one mistake, as the rest of it would be a guess.
- The messages below the box are collapsed to their number until the user opens them, so that they do not push the other settings away. Pointing at an underlined part shows its message in any case.
- The list of problems has one line for each formula, with its first mistake and the number of the others.
- The part with a mistake has no underline while the cursor is at it, as the user may not be done yet.
- The list comes from the completion package of CodeMirror, with its keys and its support for screen readers. What it offers comes from `formula/completion.ts`, as a key may hold spaces and signs: `unit-pr` is the start of `unit-price`.
- Enter and Tab pick from the list only after the user has typed a part of a name or moved in the list. Else Enter starts a line, and Tab leaves the box. Ctrl+Enter leaves it too, as a click elsewhere does, and first sets the number of a formula that uses its own field. Held too long, it does not insert a row in the form.
- The hint of a function shows above the box, and not above the line of the cursor, as it would cover the formula there. It opens when the user types, as a cursor that only passes by needs none.
- After a dot, the list has only the fields of the object before it. Picking an object adds the dot, as an object alone has no number.
- Lists are offered only inside a function for lists, and come first there. Picking one with objects adds the dot, except in `count`. A field of the items shows its first three values, and the fields come from the first 1,000 items.
- After `==` and `!=`, the options of a Choice field come first. Inside quotes, the list has only them, as a text there is no field. Inside braces, it has only fields.
- A typed `=`, `<>`, `&&`, `||`, or `!` becomes the operator of a formula at the next character, as `=` can still become `==`. A pasted one stays, and its message names the right one. A single `&` or `|` stays too.
- A click opens the list only where a field or a value is missing, such as after the operator of `price *`. A click on an operator just puts the cursor there.
- The first click on a field name only selects it, and the second one puts the cursor in it. The editor draws the cursor itself, as the browser hides it while anything is selected. The list opens when the user deletes the name or types over it, as a click alone does not tell that they want another field.

## Growth points

Three things grow, so each is a plain list with one entry per thing. Everything else is direct code.

### Field types

```ts
{ type: "dateTime", label: "Date and time", icon: CalendarClockIcon, kind: "text", textType: "dateTime", Box: DateTimeBox, settings: ["required"] }
```

- The add menu, the form, and the settings form read this list.
- A new field type is one entry and one box component.
- `kind` is what the file holds. The shape tells apart field types of the same kind.

| Values | Kinds | Text types |
| --- | --- | --- |
| Primitive | Text | Multiline, Date and time, Colour, URL, File path, Choice, ID |
| Primitive | Number, Boolean, Null | |
| Structured | Object, List | |

- A change between Text and a text type, or between two text types, changes the shape and never the text. It loses no data, so it does not ask.
- A text that does not fit its text type, such as `red` for a Date and time, is kept as it is. A message says so, such as "Not a date or time".

A Date and time holds a date, a time, or both, in ISO 8601 form. The text alone tells which:

| Filled in | Saved as |
| --- | --- |
| Date | `2026-12-28` |
| Time | `14:30:00` |
| Both | `2026-12-28T14:30:00+11:00` |
| Neither | `""` |

- Each part is a button until the user adds it, then a box. An empty box turns back into its button when the user leaves it.
- JSON Schema has a format for each of the three and none for all, so Jastri uses its own keyword.
- A date and time together take the UTC offset that the computer has on that date. It follows daylight saving when the date changes. A time alone takes none.
- Any other offset in the file stays through a change, and so does the lack of one.
- The date and time boxes are only as wide as their text and buttons, so both fit on one line more often. A time with fractions of a second gets a wider box.
- A list inside the time box shows the offset and changes it. The time on the clock stays, so the text then means another moment.

A Colour holds text in hex or RGB form:

| Form | Opaque | With an opacity |
| --- | --- | --- |
| Hex | `#3994bc` | `#3994bc80` |
| RGB with commas | `rgb(57, 148, 188)` | `rgba(57, 148, 188, 0.5)` |
| RGB with spaces | `rgb(57 148 188)` | `rgb(57 148 188 / 0.5)` |

- The picker keeps the form in the file, and the case of its hex letters. A new colour is hex.
- The picker shows numbers for RGB or HSB. This choice does not change the form.
- The eyedropper in the picker takes the colour of any pixel on the screen, also outside Jastri. The opacity stays, as a pixel has none. Escape cancels.
- Windows uses the eyedropper of the web view. WebKit has none, so `pick_screen_color` asks the system on macOS and Linux. A message says so when the system refuses.
- Any other text stays as typed, such as `red`. A message says that it is not a hex or RGB colour.

A URL holds the address of a web page:

- It starts with `http://` or `https://`. Any other text stays as typed, such as `example.com`. A message says that it is not a web address. A blank text is no problem.
- The button in the box opens the page in the browser of the user. It shows only while the text is a web address.
- The browser gets the address in its standard form, such as with `%C3%A9` for `e` with an accent. The file keeps the text as typed.
- A `format` of `uri` from another tool is kept and not used, as it also allows addresses such as `mailto:`.

A Choice holds one of its options, each a text:

- The side panel holds the options, one per line. It opens when a field becomes a Choice, and from the list itself.
- A text becomes the first option when its field becomes a Choice. Inside a list, the texts of every item become options. The options go when the field takes another type.
- A text that is none of the options is kept as it is. A message says so. A blank text is no problem.
- An `enum` of texts without an `x-input` is a Choice too, as another tool may have written it. One that holds anything else is kept and not used.

An ID names the object that it is in, such as one item of a list. Its format is picked in the side panel:

| Format | Example | Order |
| --- | --- | --- |
| UUID v4, the default | `0b9d3c5e-7a41-4f26-9c8d-2e6f1a3b5c70` | Random |
| UUID v7 | `01890a5d-ac96-774b-bcce-b302099a8057` | By time |
| ULID | `01ARZ3NDEKTSV4RRFFQ69G5FAV` | By time |
| Nano ID | `V1StGXR8_Z5jdHi6B-myT` | Random |

- A UUID, also called a GUID, has a "Hyphens" checkbox, on by default. Most programs compare IDs as text, so one typed in the other style is marked.
- A text that becomes an ID sets the format and the hyphens, when it is one. In a list, the first ID counts.
- Another setting of "Hyphens" rewrites the IDs in the field, which stay the same IDs. Another format gives each one a new ID. Between UUID v7 and ULID the new one keeps the time of the old one, so the order stays.
- Every text of the file that holds one of the old IDs gets the new one, so a link between two objects stays. Keys stay, and so do other files. A message tells how many texts changed, and it is one undo step.
- A text that is no ID, such as `user-1`, stays and is marked.
- A blank ID is filled in when its value is added or changes its type: a new field or item, a new copy of a template, or a list that becomes a List of ID.
- A duplicate gets new IDs, as it is another object. A pasted value keeps its IDs, so nothing changes on cut and paste.
- An ID in a template stays blank, or every copy would start with the same one. Its box says so.
- "New ID" in the box makes another one, as an undo step of its own.
- "Edit in every Dish..." gives an ID to each copy that lacks one, in one undo step.
- After adding a copy of a template, the cursor goes to the first field that is no ID.
- The heading of an item skips an ID, so an item with an `id` and a `name` shows its name.
- A UUID of any version fits both UUID formats. UUIDs and ULIDs fit in uppercase and lowercase. New UUIDs are lowercase, and new ULIDs uppercase.
- Any other text stays as typed. A message names the format, with an example. A blank ID is no problem.
- A field that holds the ID of another object is a Text. As an ID, it would get a new one in each new item and duplicate.
- A `format` of `uuid` without an `x-input` is an ID too, as another tool may have written it. Any other `format` is kept and not used.
- `document/identifier-text.ts` makes and checks the text. `document/identifiers.ts` fills in, renews, and rewrites the IDs of a document.

A text or number field of an item can be "Unique", off by default, beside "Required":

- It compares the field in all items of one list. Every repeated value is marked and listed as a problem, the first one too, and nothing is blocked. Blank ones do not count.
- Only a field directly in the items of a list of one type has it, and one directly in a template. In a mixed list it has no effect, as the items share no fields.
- A template that several lists follow makes the field unique in each list, not in the whole file.
- Texts must be the same letter by letter, so uppercase and lowercase differ. Numbers are compared by value, so `1.0` repeats `1`.

### Commands

- A command has a label, an optional shortcut, a test for when it is allowed, and an action.
- Buttons, menus, and shortcuts run the same command.
- Row commands live in `form/`. File commands live in `window/`.

### Settings and checks

- A setting has a name, a control, and a schema keyword.
- A setting that limits the value has one check function.

There is no plugin system, event bus, or state library. Two of a thing is an `if`, not a list.

## Form

- The whole file is one page. Objects and lists open in place.
- The name column of an object or list is as wide as its longest key with its marks, up to 180 px or 35% of the row. A longer key is cut, or wraps in a locked file. The numbers of a list take only a few pixels. So the boxes of two objects may start at different places, but each gets all the room there is.
- The name column keeps its width while a name is typed, and fits again when the box loses the focus.
- In a narrow form a box keeps room for a few letters, and nothing reaches past its edge. The buttons that do not fit are hidden, the last one first, and so is a slider. Where even the few letters do not fit, the form scrolls sideways.
- The menu button of a row is in the right margin of the form, as the drag handle is in the left one. It shows under the pointer and on the selected row.
- `row-grid.ts` holds the columns. The rows are a subgrid of the element around them, which WebKit has since Safari 16.
- A box changes the document on every key. A number, date, or time box keeps the last valid value until the typed text is one.
- One guide line marks each open level. Width lost per level stays small, and no level draws a box.
- The form and the JSON each have a header with their name and the buttons that act on that side only. It stays in place while the content scrolls. The buttons in the tab row are for the whole file: the view and the lock.
- A pinned heading takes the place of the name "Form" while the content of an open object or list scrolls. It names that object or list, after the ones around it. A click on a name goes to its heading, and the arrow collapses the innermost one.
- The page of a template has the name of the template and its buttons in the header. The pinned heading is then a bar over the first rows.
- The close button of that page is at the far right of the header, where people look for one. It goes back to the data, as the file name at the left does. "Delete" is in the menu beside the name of the template, so a click meant to close the page cannot delete it.
- The headings themselves stay in place, as dragging, linked scrolling, and going to a row measure them.
- Nothing that opens under a box moves the rows below it. Pickers and messages float.
- A box with a problem has a red border. Its message shows while the box has the focus or the pointer is over it.
- The Add button of an object or a mixed list opens a menu of types. The chosen field or item appears in place, ready to name or fill. In a list of one type, the button adds a blank item at once.
- In a list without an item type, the type of the first item becomes the one of the list. "Mixed" in that menu holds the types again, for a first item in a mixed list.
- Every menu of types lists the text types under Text. A click or Enter on Text picks Text. Hovering, its arrow, or the right arrow key opens the text types.
- A thin line before the arrow marks a label that can be picked, such as Text. Without the line, a click on the label opens the items, as with Templates.
- The heading of a list names its item type beside the count, or says "Choose type". A click opens the menu of item types, which ticks the current one. "Change item type" in the row menu does the same for the keyboard.
- That menu says how many items each type would blank, such as "Loses 3 of 3". It counts once, when it opens, as a long list takes time to go through.
- "Paste JSON..." in the row menu of a list adds at its end.
- The root has no row, so a root list has a line with both above its first row.
- A new number starts at 0. A null there would lose the type the user picked.
- Adding a field and naming it is one undo step. Escape on the first name takes the field back.
- Enter in the last item of a list adds another of its type. Enter in a new item with nothing typed takes it back and ends the run.
- Adding an item and filling it in is one undo step.
- Pasted JSON takes the indentation of the file. Its comments are left out.
- Cut, copy, and paste act on the selected row. In a box they act on its text. Ctrl+Shift+C acts on the row there too.
- A pasted row goes directly below the selected one, as in a text editor. Below an open object or list, that is its first entry. With no selected row, it goes to the end of the object or list of the focused Add button, else of the root.
- The pasted row is selected and closed, so the next one goes below it.
- The clipboard holds plain JSON for other programs. For a field that is its key and value, such as `"port": 80`, as in a text editor. An item has only its value. "Copy value" (Ctrl+Shift+C) leaves the key out, as `"port": 80` is not a JSON file by itself. Jastri remembers the clip, with its key and settings, and uses it while the clipboard still holds the same text.
- A pasted field keeps its key. One that is taken gets a number, such as `port_2`, and one without a key is `new_field`. No name box opens, so Ctrl+V can be pressed again and again. F2 renames the row.
- A clip gives its settings and template link to the new place, unless that place shares settings with other values. In another file the link goes, and the settings of the template are copied.
- Fields without braces, such as `"port": 80, "host": "x"`, are pasted as several fields, and items without brackets as several items. It is one undo step, and the last new row is selected.
- Fields that go into a list are pasted as one object, and items that go into an object as one list. Nothing is lost then.
- Pasted text that is not JSON opens the Paste JSON dialog, with the problem. The dialog takes the same texts as Ctrl+V.
- A primitive value or an object that becomes a list is kept as its first item.
- A type change that loses data has a red note in the menu, and asks first. Undo brings the data back.
- Every field and every item of a mixed list shows the icon of its type. A click on it opens the list of types. An item of a list of one type shows none, except for a blank `null` and an item that does not fit.
- The heading of an object shows its number of fields as `{6}`, and the one of a list its number of items as `[500]`. Pointing at it shows the number in words. `EntryCount` draws it, in the outline too.
- Objects are purple and lists are teal, on the count and on the type icon. The brackets differ as well, so the colour is never the only sign. A type icon with a problem stays red.
- A null shows as plain text. Enter or the right arrow on its row opens the same list.
- The rows of an object or list share one row menu and one menu of types, so a long list stays quick to draw.
- A right-click on a row, or on its drag handle, selects the row and opens the row menu at the pointer. A box the user is typing in has the menu for its text. A box without the focus gives the row menu, as the name and value boxes fill most of a row.
- A mixed list puts the type of its last item first in its Add menu, or of the item beside the new one when it is inserted in between.
- Every object or list that follows a template shows its name in a tag.
- A list always shows its items as rows below each other, whatever they hold. A table for some lists would show the same kind of data in two ways.
- The whole form scrolls as one page, however long a list is.
- Only the first part of a very long list is drawn, until the user asks for more. Going to a hidden row, or moving a row to a hidden place, draws about 100 rows around it, with a "Show more" button in each gap.
- Going to a problem opens the objects and lists around it. Its box gets the focus, or else its row. A missing field without a row leads to its object.
- A closed object or list with a problem inside has a red dot at the end of its row. An open one has none, as the rows inside show where the problem is.
- A repeated key has a red border around its name, on every field but the first. Its problem goes to the name, not to the value.
- The problems panel below the form lists every problem of the data. Choosing one goes to it, and the panel stays open. A template on screen makes way for the data.
- The count in the title bar and Ctrl+Shift+M open and close the problems panel, as in VS Code. It starts closed. The count hides when there is no problem. Its icon is yellow while there is one, as a problem never stops the user. Red marks the exact box or row. The `*` of a required field is the one red mark that is no problem.
- Dragging the gap above the problems panel changes its height. It lasts until the app closes, as the width of the JSON does. The form always keeps a part of the height.
- The up and down arrows move through the list, Enter goes to the problem, and Escape goes back to the form. It draws the first 200 problems, until the user asks for more.
- Each line starts with its number in the list. A right-click offers to copy the message, alone or with its path. Ctrl+C copies the message.
- A click anywhere in a row selects it. The row stays selected and takes the row shortcuts until another row or an Add button is.
- The up and down arrows move the selection through the rows and Add buttons on screen. Enter or Space opens or closes an object or list, and goes into the box of a primitive value.
- On a selected row, left goes to the name and right to the content. Escape leaves either box for the row.
- Del removes the selected row and selects the next one. It does not ask, since undo brings the row back.
- The side panel shows the settings of the selected fields, at the right of the form. It follows the selection and does not take the focus.
- For one field it has the name and the value too, so the user can stay there. The name is the title, and a click on it renames the field. An item has no name, and an object or list has no value.
- The value shows as the file has it, without the pickers, buttons, and sliders of the form. A boolean is a list of `true` and `false`. `ValueBox` draws both.
- A line sets the name and the value, which belong to this field only, apart from the settings. Those can apply to every copy of a template, and the panel says so right below the line.
- A value cleared in the panel keeps its box while the panel has the focus. A field that its template remembers leaves the file after that, as it does in the form, and its row stays.
- "Settings" in the row menu, and a Choice without options, open the panel and go to one of its boxes: the options, the min, or else the description. Escape goes back to the row.
- The title bar button and Ctrl+Alt+B open and close the panel, as in VS Code. It starts closed.
- In a narrow window the panel gives way first, so the form stays usable.
- A field always shows its real key. It has no other name for the screen, as the key is what the file holds and what other programs read. A `title` that another tool gave a field stays in the sidecar and does not show.
- A required field has a `*` directly after its key. It is red, as in most forms, also when the field is filled in. It stays visible when the key is cut.
- A unique field has a "not equal" icon, and one with a description a question mark. In a row with a box they line up before the box, where a shorter key leaves room.
- The marks show in a locked file and on the page of a template too.
- The icon of a unique field only shows where "Unique" has an effect, as its checkbox does. The setting itself stays, such as after the field was pasted into an object outside a list.
- Pointing at the question mark of a description or reaching it with Tab shows the text in a tooltip. A click keeps the text open until a click elsewhere or Escape. Text in the row would show again in every copy of a template.
- A description, and whether a field is required or unique, belong to the field, not to its value. They stay when the field gets another type or key, or follows a template. A duplicate gets them too, and so does a pasted field.
- A setting applies as it is typed. One visit to its box is one undo step.
- A number can be limited to integers. `5.0` is one, as in JSON Schema, and stays as written.
- A number with both limits can show a slider beside its box. Without both, the slider hides and its setting stays.
- One drag of the slider is one undo step. The step only affects the slider, so any number can be typed. The slider then shows the closest place it has.
- Without a step, the slider moves by 1. It moves by 0.01 in a range of 1 or less, and where a limit has decimals.
- A blank step is 1, or 0.01 when the range is 1 or less. For integers it is always 1.
- Inside a list of one type, the panel and the types that change a setting say "Applies to every item". For a template the panel names it, such as "Applies to every Dish". An item of a mixed list has its own settings.
- "Same as last" in a mixed list also copies the settings of the last item. "Same as above" and "Same as below" do so when inserting in between.

### Selecting several rows

- Ctrl+click adds a row or takes it out, Cmd+click on a Mac. Shift+click selects every row up to the clicked one, and Shift+Up and Shift+Down go on by one row. Escape goes back to one row, and so does a plain click.
- Ctrl+click works anywhere in a row, also on a box, a heading, or the drag handle. Only the box that the user is typing in keeps its own clicks.
- The last picked row is the active one. It has the focus, the JSON marks it, and `OpenFile` keeps its id as the selected row. `DocumentForm` keeps the others, and drops them when another row becomes the selected one.
- The colour of several rows is stronger than that of one, with a line at the left, so the user can count them. It goes on behind the drag handle.
- The side panel shows only the settings that all of them have. One that differs says "Mixed" and stays as it is until the user changes it. A click on a mixed checkbox ticks it for all.
- A change goes to all of them as one undo step. Rows that share their settings, such as the same field in two copies of a template, get it once.
- The Value box sets the value of all of them. It shows the value that they share, or "Mixed", and nothing changes until the user types. `12` on the way to `12 * 2` is in the file for a moment, and the first character that makes it a calculation brings back every old number.
- There is a Value box only when all rows have the same type. Objects, lists, and nulls have none. Neither do unique fields and IDs, as the same value would be a problem, the results of a formula, and choices with different options.
- `self` works in the box while the numbers are the same. Different numbers have no single one to stand for.
- There is no box for the name, as two fields of an object cannot have the same one.
- Del removes all of them as one undo step, and so does the row menu. On the page of a template, one question covers the copies. In a locked file nothing is removed when a field is among them.
- Every other command of a row works on one row at a time, and says so. Going into a box or onto a heading goes back to one row, as typing changes only that one.
- An object can be selected together with rows inside it. Removing it removes them too.
- `findPlacedEntries` and `removeEntries` go through the file once, however many rows are selected. One pass for each row would take seconds in a large file.

### Inserting rows

- "Insert above" and "Insert below" are the first entries of the row menu, which a click on the drag handle opens. Ctrl+Shift+Enter and Ctrl+Enter do the same for the selected row, also in a box.
- They do the same as the Add button. While they ask for a type, a line with a plus across the form shows the exact place.
- Nothing for inserting shows while the pointer moves over the form. A plus between the rows was in the way, as the pointer crosses them all the time and a new row is rarely wanted.
- A list of one type does not ask, so Ctrl+Enter adds the next item at once.
- "Insert below" on an open object or list adds the row after all of it, beside that object or list. "Insert above" on its first row adds a row at the start of it. An empty one has only its Add button.
- Escape in the menu goes back to where the user was. Escape on the first name takes the field back and goes to the row beside it.
- In a locked file, only a list of one type takes new items. Elsewhere the menu leaves the two entries out, and the shortcuts say that the file is locked.
- `RowInsert` draws the line and opens the menu of types, once for the whole form. `insert-place.ts` finds the place of the new row.

### Moving rows

- Alt+Up and Alt+Down move the selected row by one place. "Move to top" and "Move to bottom" in the row menu go all the way, as dragging over a thousand rows is slow.
- A handle of six dots at the left of a row shows while the pointer is on the row, or in the space left of it. The hover colour of the row goes around the handle. Only the handle starts a drag, so text in a box can still be selected with the mouse.
- A click on the handle selects the row and opens the row menu below the dots. A second click closes it. The handle stays at the row while its menu is open.
- In a row with a tall text box, the name, the type, and the row menu are on the first line of the text. The handle is halfway up, as it moves the whole row, and it follows when the user makes the box taller.
- `RowDrag` draws one handle for the whole form and puts it at the row under the pointer. One in every row would make a long list slow to draw.
- A see-through copy of the row follows the pointer. The other rows slide aside and leave a slot where the row will land, and the object or list that takes it is marked. On the drop, the copy slides into the slot. Near the top or bottom edge, the page scrolls. Escape cancels. All other keys wait until the drag ends, as typing or an undo would change the rows under it.
- The row lands at the edge of a row that is nearest to the pointer, counted from where the rows are without the slot. The slot would otherwise move the edges under the pointer. Hidden rows behind "Show more" have a place on both sides.
- A row can go to any place in the file, except into itself. Another tab takes it by cut and paste.
- The slot above the Add button of an object or list is its last place, and the one below that button is the place after it. The slot starts at the indentation of the place, so the two look different.
- An open object or list closes while it is dragged, or its slot would push the other rows off the screen. It opens again on the drop.
- The slides only change how the page looks. Its layout stays as it was until the drop, so nothing is laid out again for each frame. `RowSlide` shifts the rows between the old place and the new one, `findBetween` finds them, and `RowLift` holds the copy.
- The slides take 150 ms. Without motion in the system settings, the rows change places at once.
- Holding the row over the middle of a closed object or list for 0.6 seconds opens it. It does not slide away in that time. Near its edges it stays closed, as the user then puts the row above or below it. An empty one takes the row above its Add button.
- Each frame measures only the rows on the way from the root to the pointer. Measuring every open row would be slow.
- A drop is never refused for a conflict. The row lands, and the problems panel shows what is wrong.
- A field keeps its key, even when the object has that key already. Both are then marked as not unique. Pasting gives a number instead, as a copy is a new field.
- A field that goes into a list loses its key, as items have none. An item that goes into an object becomes `new_field`, as in pasting.
- A list of one type converts or refuses a value of another type, as in pasting. See "Item types".
- The settings and comments of the row go with it. Where the new place has settings or a field with the same key, the settings of that place count, and a short message says that some of the row are gone. The same message shows when a field loses its description in a list.
- The document changes once, when the row is dropped, so a drag is one undo step.
- `moveEntry` in `document/edits.ts` moves an entry inside its object or list, with its comments. `moveEntryInto` in `document/entry-move.ts` moves it into another one, as one edit. The value keeps its id, so open objects stay open.
- The comments and the lines of a moved value are indented for its new depth. Without comments around it, the row is laid out like those beside it.
- The drag follows the pointer itself. Tauri takes over the drag and drop of the browser on Windows, for files that are dropped on the window.
- In a locked file, a field has no handle. An item can go to another place in its list, or into a list that would take it by pasting. No settings change then.

### Search

- Ctrl+F opens a bar at the top right of the form, as in VS Code. It shows the number of results, such as "3 of 12", and has buttons for the next one, the previous one, match case (Alt+C), and match whole word (Alt+W).
- It searches the keys and the primitive values, as the file holds them. Closed objects and lists count too, and so do rows that are not drawn.
- A drop-down list in the bar limits the search to keys or to values. The highlight follows it. Items have no key, so a search of keys never finds one.
- A word is a run of letters, digits and underscores, as in VS Code. So a search for the whole word `port` finds "Port 80", but not `ports` or `support_port`.
- A row is one result, even when its key and its value both contain the text.
- Typing only counts the results. Going to each one while the user types would leave many objects open.
- Enter and Shift+Enter go to the next and the previous result, from the selected row on. The objects and lists around it open, and its row is selected. The focus stays in the bar. Escape goes to the row.
- F3 and Shift+F3 do the same from anywhere in the form, and take the focus to the row. With the bar closed, they open it.
- While the bar is open, the matching letters of a key are highlighted, and so is the whole box of a value that matches. A browser cannot colour part of the text in a box.
- The highlight is the reverse of the page: white in the dark theme, black in the light one.
- A key that can be renamed is a box too. While it is not being edited, `NameBox` hides the text of the box and shows a highlighted copy in the same place.
- Rows in a closed object are not drawn, so nothing marks the object. Enter opens it.
- While the bar is open, there is space above the first row, so that row can scroll clear of the bar. The rows on screen stay where they are when the bar opens.
- The bar and its text stay when the user goes to another tab. On the page of a template, it searches that template.
- `document/search.ts` finds the results. A search of 6 MB takes 10 to 18 ms, so it runs on every key and every edit.
- Ignoring case keeps the length of a text, so that places in it fit. A capital I with a dot counts as an i.

### Replace

- Ctrl+H, or Cmd+Option+F on a Mac, opens a second row in the search bar, as in VS Code. The arrow at its left does the same.
- "Replace" and Enter in the box change the selected result and go to the next one. When the selected row is no result, they only go to one, so the user sees what would change.
- "Replace all" and Ctrl+Alt+Enter, or Cmd+Enter on a Mac, change every result as one undo step. A message tells how many changed, and why others did not.
- There is no preview. The highlight shows the results on screen, and one undo takes the replace back. Right after a replace, Ctrl+Z in the box is the undo of the file, and after typing it is the one of the box.
- While the structure is locked, only a search in values can replace. The buttons are off otherwise, with the reason under the box. The scopes that take in keys are red, on the button and in its list, and "Search in values" in the reason switches the scope. It never switches by itself, as the results would change without the user asking. Keys are never skipped for the lock, as "Replace all" would look finished then.
- The page of a template offers no replace.
- `document/replace.ts` changes the matching part of the keys and values of some search results, one or all of them. The scope of the search tells which of the two.
- A key stays when the new one is blank, or when another field of the object has it. Of two fields that would get the same key, the first one gets it.
- A number or a boolean changes only when the new text is one too. A `null` never changes. A replace never changes the type of a value.
- The result counts what changed and what stayed, for a message.
- `document/renamed-schema.ts` moves the settings of all renamed fields in one pass. Renaming the fields of a list one by one with `renameField` gets slow in a large file.
- When only some of the fields that share settings are renamed, both keys have the settings. Fields that had the new key before keep theirs.
- A field of a template is renamed once every copy that had it has the new key, also when the results are replaced one after another. Otherwise each copy would have an extra field and lack one. The default value stays.
- The field of the template stays when no copy has it, or when the template has the new key already.
- There is no question about this, unlike on the page of a template, as the copies have the new key already.
- Replacing 30,000 keys in a file of 5 MB takes about 40 ms.

## JSON view

The form and the JSON view edit the same document. Neither writes to the disk before a save.

- Three buttons beside the lock pick what a tab shows: the form, both side by side, or the JSON. A file opens with the form, and the choice lasts until its tab closes.
- `OpenFile.view` holds the choice. The JSON sits in the same row as the form, so the side panel and the problems panel stay in every view.
- A search never changes the view. With only the JSON open, a search or a chosen problem goes to the place in the text.
- Choosing the problem of a draft opens the JSON beside the form when only the form shows.
- `isForRows` and `runKey` in `Form.svelte` skip keys and the clipboard in the JSON. Else Delete in the text would remove the selected row.
- The document stays the source of both, since it holds the ids and the settings. The text comes from `writeJson`, so it is what a save writes.
- The JSON view always shows the data of the file, never a template or the sidecar.
- Typing reaches the document after a pause of 120 ms. A large file waits longer, 1 ms for every 10,000 characters, as all of its text is read again.
- `OpenFile.typeText` notes typing at once, so the file is unsaved from the first letter. An undo, a save, a press of the pointer, and leaving the text read it without the pause. Nothing then runs on an older document.
- An edit in the form changes only the part of the text that differs. The cursor and the scroll position then stay.
- The text keeps its line endings. The editor holds every line break as `\n`.
- An edit above or below the data, such as in a comment, makes the file unsaved too.
- The JSON is read-only while the structure is locked, as an edit of the text can change anything. Typing shows the same message as in the form.

### Linking the selection

- Selecting a row marks its lines in the JSON, and scrolls to them when they are off screen. A value that shares its lines with others, such as in `[1, 2]`, is marked alone.
- Moving the cursor selects the row of the innermost value at the cursor at once. While the cursor keeps moving, as with a held arrow key, it selects a row every 100 ms. The objects and lists around it open.
- Neither side takes the focus from the other, and the text does not scroll while the cursor is in it.
- Beside a comma or in the indentation, the cursor counts as in the entry on that line. The root and text outside the data have no row, so nothing is selected there.
- `findValueRanges` in `document/json.ts` gives the place of every value. It runs the writer that makes the text, so the ids and the places always agree. The result is kept until the next edit.
- While there is a draft the places are unknown. The mark then moves with the text, and the cursor selects nothing.
- On the page of a template nothing is linked, as the text is that of the data.

### Linking the scrolling

- While the form and the JSON are side by side, scrolling one also scrolls the other. The value at the top of one is then at the top of the other, and between two rows both move evenly.
- Only the side that the user scrolls leads, with the wheel, a scroll bar, or Page Up and Page Down in the form. Going to a selected row does not count, else the two sides would push each other.
- Objects stay closed. While the text passes the lines of a closed object, the form waits at its row. When the form leads, the text waits at the first line of an object with more than a screen of lines. Rows behind "Show more" work the same way.
- Of several rows on one line of the text, only the first one guides the scrolling.
- `window/scroll-link.ts` holds the rules. `JsonColumn` pairs the rows on screen with their lines.
- Nothing is linked on the page of a template, or while there is a draft.

### Collapsing

- An object or list on several lines collapses to one, by the arrow beside its line number. Ctrl+Shift+[ collapses the one at the cursor, and Ctrl+Shift+] opens it again.
- Two buttons in the header of the form collapse or expand everything in the form, and two in the header of the JSON everything there. Neither changes the other side. The root stays open, so its keys show.
- The JSON draws only the lines on screen, but the form draws every open row. "Expand all" opens the form one level after the other, and stops at 2,000 rows with a message. Drawing them takes about 0.4 s, and 4,000 rows more than 1 s. Rows behind "Show more" stay closed.
- When "Collapse all" hides the selected row, the field or item of the root around it is selected instead.
- `json-view/folding.ts` takes the places from `findValueRanges`. They move with the text while the user types, so collapsing also works in a draft.
- Collapsed parts are kept by the id of their value, so they outlast an edit in the form and a change of tab. They last until the file closes.
- The form keeps its own open rows. Selecting a row in it opens the collapsed parts around its value. Scrolling opens nothing.

### Indentation

- The indentation button is in the header of the JSON. It sets the indentation of the file to 2 or 4 spaces. A check mark shows the current one.
- It changes only the space at the start of the lines. Line breaks, comments, short lists on one line, numbers, and the order of keys stay. A file on one line has no lines to follow, so every field and item gets its own.
- "Minify" puts the data on one line, without comments, trailing commas, or spaces. When the file has comments, a red note in the menu says so, and Jastri asks first.
- Both are one undo step of the file, not a preference. Saving an opened file never changes its indentation by itself.
- Tabs are read but not offered, as every program shows them with another width. A file without any indentation is read too, and its new fields then start at the left edge like the others.
- Both work while the structure is locked, as no key or value changes. They are off while there is a draft.
- Every value keeps its id, so the settings, the selected row, and the collapsed parts stay. Only Minify opens those, as one line has nothing to collapse. The cursor stays in the same value, and so does the first line on screen.
- `document/spacing.ts` changes the spacing. `findSameOffset` in `document/value-range.ts` gives the new places. For a file of 5 MB this takes 0.3 to 0.5 s.

### Find and replace in the text

- The form and the JSON share one search bar with one searched text. Side by side, the bar opens over the side used last.
- The search goes through the text as it is written, so it finds comments and brackets too. It has no choice between keys and values.
- With text selected in the JSON, Ctrl+F searches for that text, as in VS Code.
- Going to a result opens the collapsed parts around it, and selects its row in the form.
- "Replace all" is one undo step. A replacement can leave text that is not JSON, which is then a draft like any other.
- While the structure is locked, nothing can be replaced in the text. The reason shows under the box.
- `findTextPlaces` in `document/search.ts` finds the places, so match case and whole word mean the same on both sides. The search package of CodeMirror has rules of its own, so it is not used.
- `json-view/text-search.ts` highlights only the lines on screen. In a file of 5 MB, replacing 40,000 results takes about 0.6 s.

### Matching text to rows

`readJson` gives every value a new id. Open rows, the selection, and the settings of items hang on ids, so the new values are matched to the old ones:

1. A value that did not change is the old value itself. The form does not draw it again.
2. Fields are matched by key, from both ends of the object first. A key that is the same as another one while it is typed then stays apart from it. When keys of an object are gone and as many new ones are below the same field, the fields were renamed, and their settings go with them.
3. Items are matched from both ends of the list while they are equal. Of the rest, equal ones are matched wherever they moved, and then the others in order.
4. A matched value of the same kind keeps its id. One of another kind is new.

- The settings of a field that is gone from the text stay, so a cut and paste in the text does not lose them.
- A key is typed letter by letter, so the settings are taken from the document before the first letter, as in the name box.
- `document/edited-text.ts` does the matching. The document it returns writes exactly the typed text.
- For a file of 6 MB this takes about 170 ms, of which reading the text takes 115 ms.

### Draft

Text that is not JSON yet is a draft. `document/draft.ts` keeps it as the last document that could be read, and the part of the text that differs. `OpenFile` holds it, so it outlasts a change of tab.

- The form shows the last version that could be read, and cannot be edited. An edit there would overwrite the draft, so `OpenFile.edit` does nothing then.
- The line to fix has a wavy red underline, with the message as a tooltip. It is also the first line of the problems panel, and choosing it goes to the place in the text. Both come 300 ms after the last edit, as other problems do.
- The problems of the last document stay in the list. A click on the form says that the JSON must be fixed first.
- The lock button is off, as it would edit the document.
- A draft counts as unsaved. Save does not write it, but says why and goes to the line, as Jastri could not open that file again. `OpenFile` refuses to write one, wherever the save comes from.

### Undo in the text

- The form and the JSON view share the history of the document. The text editor has none of its own.
- A draft is a state of that history like a document. It takes little room, as it holds only what differs.
- Typing without a pause of 500 ms at one place is one undo step.
- After an undo in the text, the cursor goes to what changed.
- While there is a draft, undo takes back the typing of the draft first.
- When only the form shows, undo and redo pass over drafts, as a draft would take the form out of use.

### Text editor

- CodeMirror 6 draws the text. It draws only the lines on screen, so a large file stays usable. Only `code-editor/`, `json-view/`, and the formula editor in `form/` import it.
- Highlighting is a small reader of our own. The JSON package of CodeMirror marks comments and trailing commas as errors, and Jastri allows both.
- Keys, texts, numbers, `true`, `false`, `null`, and comments have a colour. Brackets, colons, and commas have the colour of plain text.
- The colours are theme colours in `app.css`, from the VS Code default themes.
- The bracket that belongs to the one at the cursor is marked.
- CodeMirror adds its styles in a `<style>` element, which the content security policy may block. In a shadow root it uses style sheets made in code instead. The policy does not get looser for it.
- Styles of the page end at a shadow root, but theme colours reach into it. The scroll bars have their own file, `controls/scroll-bar.css`, which both use.
- A new line keeps the indentation, and gets one level more after an opening bracket. A closing bracket on a new line moves back.
- Tab indents. Escape and then Tab leaves the text.
- The JSON view has no autocomplete in 0.1.

## Look

- One tooltip serves the whole app and follows the pointer and the Tab key. In a test, a tooltip around each of 600 buttons took 90 ms to draw, a plain attribute on each took 8 ms.
- A tooltip stays away when its element shows the same text in full.
- Bits UI supplies the behaviour of menus, dialogs, tooltips, drop-down lists, and the calendar: keyboard, focus, and position.
- Tailwind supplies the style. `src/app.css` holds the theme: colours, sizes, and fonts.
- Theme colours are named by role, with the names shadcn uses: `background`, `foreground`, `muted`, `border`, `primary`, `destructive`. `frame` is our own.
- The window has three columns: the outline and templates, the file, and the side panel. Each is a rounded panel, with a gap between them. The problems are a panel of their own below the file. All have the page colour, and the frame around them has its own.
- The panel of the file has the tab bar at its top, then the messages about the file, then the form and the JSON side by side. The start screen takes the place of the last two.
- The line between the form and the JSON starts below their headers, as the tab on screen runs into that row.
- The title bar and the tab bar have the colour of the frame. The tab bar lies inside the border of a panel, which sets it apart from what moves the window.
- The tab on screen has the colour of the page and opens the line below the tab bar, so it is one piece with its file. `TabShape` draws it.
- `App.svelte` lays out the tab bar, the file, and the side panel as cells of one grid. The tab bar stays while the file below it changes, as a tab can be dragged during that. The side panel starts beside the tab bar, although it belongs to `DocumentForm`.
- The gap, the frame colour, and the corners are set once, in `app.css`. The handle that resizes a panel lies in the gap, or on the line between the form and the JSON, and works with the arrow keys too. A panel cuts off what runs over its corners, so the handle and the search bar sit outside the cut-off part.
- Theme colours are CSS variables. A theme or one area can set them again.
- The full Tailwind palette stays available, such as `bg-blue-500`.
- A control has a default look and takes a `class` that overrides it.
- The View menu offers the theme of the system, light, or dark. The choice is in `preferences.json`, in the settings folder of the app. Rust reads it before the window shows, so the window never starts in the other theme.
- The theme is set on the window, and the web view passes it on to the page. `app.css` only knows light and dark, in `light-dark()`.
- Colours start from the VS Code default themes, light and dark. `app.css` names the source and licence.

## Security

- The content security policy allows the files of the app and nothing from the web.
- The window gets only the Tauri permissions it uses.
- Text from a file is always shown as text. `{@html}` is not used.
- A file path is never opened, only shown in the file manager. The window lacks the permission to open one, as a file could start a program.
- A web link opens in the browser of the user, and only on a click. `readUrl` takes only `http` and `https`, and `capabilities/default.json` allows nothing else, as another scheme could start a program.

## Browser differences

Tauri draws with the browser of each system: Edge on Windows, WebKit on macOS and Linux.

- A CSS or browser feature that WebKit lacks may improve the look. It must not carry a function.
- Boxes that grow with their text are such a feature.
- The build runs on all three systems from the start.

## Licences

Jastri is under GPL-3.0-or-later. Most libraries in it ask to pass on their licence texts with the app.

- `THIRD_PARTY_LICENSES.txt` holds the text of every library in the app, for all three systems. It is in Git, so it can be read without installing Jastri.
- `npm run licenses` writes it again. Run it after a library was added, updated, or removed.
- `licenses/collect.mjs` asks Vite and Cargo what ends up in the app. Tools that only build it are left out.
- Where a Rust library offers a choice with MIT, the file has the MIT text. It is shorter, and it goes with the GPL.
- A library without a licence text stops the script. Its text then goes into `licenses/`, taken from the project of the library.
- The installers put this file and `LICENSE` beside the app, through `resources` in `tauri.conf.json`.

## Release

- `scripts/build-release.mjs` builds the installers for the system that it runs on. It runs the same way on a computer and on GitHub, so it can be tried without a push. It is JavaScript, as every system already needs Node.
- `.github/workflows/release.yml` only prepares the three systems, runs the script, and collects the installers.
- The script stops when the version differs between `package.json`, `tauri.conf.json`, and `Cargo.toml`, when the tag does not fit it, or when `THIRD_PARTY_LICENSES.txt` is out of date.

| System | Installer |
| --- | --- |
| Windows | `.exe`. It installs for one user, without administrator rights. A `.zip` holds the app alone, to run without installing |
| macOS | `.dmg` with one app for Intel and Apple Silicon |
| Linux | `.deb`, and an `.AppImage` that runs without installing |

- A tag puts them in a draft release. Nobody else sees it until it is published by hand.
- Linux builds run on Ubuntu 22.04. An app built on a newer system needs its newer libraries, and does not start on an older one.
- The app for Windows is one file, and needs only the DLLs of Windows and WebView2. The installer adds WebView2 where it is missing, the zip does not.
- The app from the zip keeps its settings in the same folder of the user as an installed one, not beside itself.
- The app has no paid certificate. On macOS it gets an ad-hoc signature, one without a name behind it. Without any, macOS calls a downloaded app damaged on Apple Silicon.

## Room for later

| Feature | What it needs |
| --- | --- |
| Folder | One shared copy of the templates of a project, a Rust command that lists a folder, a file tree, and settings in `.jastri/` |
| Folder as a table | A folder, and a table that takes each row from a different file |
| Preferences | More values in `preferences.json`, which holds only the theme today, and a preferences screen |
| Own shortcuts | The keys of the user from `preferences.json`, put over those of the table in `controls/shortcuts.ts`, and a screen to change them that warns when two commands get the same keys |
| Own theme colours | Values from `preferences.json` for the CSS variables in `app.css`, and for the window colour in `window_theme.rs` |
| Format file | A rule for which short lists stay on one line. `applyIndentation` already gives every entry of a file on one line its own |
| Movable panels | The places of all panels at the level of `App.svelte`. The side panel and the problems panel are placed in `DocumentForm.svelte` today. They get their content as props, so only their places change |
| Batch edit across files | A folder, and one undo step that covers several open files |
| File watcher | A Rust watcher that reports a changed path. The stamp still guards each write |
| File association | An entry in the Tauri settings, and a path taken at launch |
| Links between files | A setting that marks a field as a link, and a command that opens its target |
| Changes since the last commit | A Rust command that returns the committed text of a file. The reader and form do the rest |
| Custom layout | A file in `.jastri/` that says what is shown and where. It never changes the data or its order |
| Preview of video and audio | A way to stream a file from the disk to a File path field, and a message for a format that the system cannot play |
| Base64 image | A row command, and a Rust command that encodes a file |
| Choice of where settings go | A setting that picks a sidecar, `.jastri/`, or neither, and a rule for when both exist |
| Older encodings | A choice of encoding when opening |
| Web previews | Web access as a setting, off by default |

- A form component takes a value and its shape, and never assumes where on the page it is drawn. A folder as a table and a custom layout reuse it.
- A batch edit is a list of ordinary edits saved as one undo step.
- Long text is never drawn in full in a one-line box, so a Base64 value cannot slow the form.
