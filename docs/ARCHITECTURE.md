# Jastri Architecture

## Principles

- `JsonNode` is the document. There is no parallel data model.
- One path vocabulary: RFC 6901 JSON Pointer, such as `/items/0/title`.
- Core knows nothing about Avalonia.
- Nothing in the app uses reflection. See Native AOT below.

## Who uses the app

Two people, and they are often not the same person.

| Person | What they do | How often |
| --- | --- | --- |
| Author | Defines the fields | Once per project |
| Editor | Fills the form | Every day |

The form is the product. The editor never sees JSON. Every design choice serves that.

## Projects

| Project | Depends on | Job |
| --- | --- | --- |
| `Jastri.Core` | `System.Text.Json` only | Document, schema, validation |
| `Jastri.Desktop` | Core, Avalonia | View models and views |
| `Jastri.Test` | Core, Desktop | Unit tests, no window |

All code lives under `src/`. Add a fourth project only when a real need appears.

Tests reach into Desktop because a field view model holds no Avalonia type, so a test can
construct one. Views stay thin and stay untested.

## The document

`Document` owns the data `JsonNode`, the schema, the file path, and the undo log.

```csharp
var doc = Document.Open("content.json");   // loads data plus sidecar schema
doc.Set("/site/title", "Hello");
doc.Undo();
var errors = doc.Validate();               // list of (pointer, message)
doc.Save();
```

Four mutators, all undoable: `Set`, `Insert`, `Remove`, `Move`.

Each takes an edit target, data or schema. Data is the default, so an editor-facing call
reads the same as before. `Move` reorders inside one array, or reorders the keys of one
object, which is how a field is dragged into place.

Three rules keep undo honest:

- `Document` is the only writer. Every edit, data or schema, goes through the four
  mutators. Nothing else writes to the DOM.
- A mutator clones any node it is given. The caller keeps no live reference into
  the document.
- One event, `Changed`, fires after every mutation, undo, and redo. It carries the
  pointer, the kind of change, and the target. The UI listens and refreshes. Nothing polls.

`Save` writes to a temp file in the same folder, then renames it over the target.
A crash mid-save cannot destroy the file. An edited schema is written beside the data as
`name.schema.json`. A schema nobody edited is left alone.

Using the DOM gives four features at no cost:

| Feature | Reason |
| --- | --- |
| Key order kept | `JsonObject` keeps insert order |
| Unknown keys kept | The app never touches them |
| Number form kept | A parsed `JsonValue` holds the raw text |
| No reflection | The DOM needs none |

### Number backing

A `JsonValue` carries its number two ways, and a reader must allow for both.

- A value parsed from a file holds raw text, so it reads back as any number type.
- A value the app writes holds the CLR type it was made from, so one made from a `long`
  does not read back as a `double`.
- A reader of a number tries `double`, then `long`. Otherwise a whole number written in the
  session is lost until the file is reopened.

## Undo

One record type, two shapes.

- `SetValue` stores the pointer, the old node, and the new node.
- `ReplaceContainer` stores the pointer and a clone of the array or object, before and after.

Scalar edits use `SetValue`, so a large array is never cloned for a keystroke.
Structural edits use `ReplaceContainer`. This is correct for any structure change.
The UI debounces typing, so a word of text makes one undo entry, not one per key.

Schema edits share this one stack. The author tunes a field, presses undo, and the
schema change reverts, in order with the data edits.

`BeginBatch` groups edits into one step. Adding a field writes the schema and the data,
and one undo must revert both. `Changed` is held back until the batch closes, so no
listener sees a half finished edit.

The record shapes are internal to Core. Callers see only `Undo` and `Redo`. If large
arrays make `ReplaceContainer` too costly, it can swap to inverse operations, which
store one node instead of two clones. That swap breaks nothing.

## The schema

The file on disk is a JSON Schema subset. It is read as a `JsonNode` and parsed once
into a `FieldSchema` tree. Nothing after the parser sees JSON Schema.

`FieldSchema` is one type. It holds the key, a `FieldKind` enum, the label, the
description, the default, the constraints, and the child fields. Code branches on
`FieldKind` with an exhaustive switch.

### Supported keywords

`type`, `title`, `description`, `default`, `required`, `properties`, `items`, `enum`,
`minimum`, `maximum`, `multipleOf`, `minLength`, `maxLength`, `pattern`, `format`,
`oneOf`, `const`, `x-widget`, `x-hidden`, `x-row-label`.

A list is loose, shaped, or tagged, and the state is read from `items` rather than declared.
Loose is `items` absent, and rows share nothing. Shaped is one schema every row takes. Tagged
is a `oneOf` whose branches each pin one key to a `const` string, and a row takes the branch
its tag names. A `oneOf` with no key pinned apart is refused into `UnknownKeywords`, because
picking a branch by trial matches two as often as none.

Field order comes from the key order in `properties`. There is no order keyword.

`x-hidden` takes a field out of the form and leaves it in the tree. The data is untouched
and the rules still run, so a hidden field cannot become an invisible broken field.

`x-row-label` sits on the row shape and names one of its keys. It says how a list draws its
rows rather than what a row holds, so validation skips it. A shape names its own rows, so each
branch of a tagged list names a different key. With no key named, the first text field of the
row names it.

### Widget map

| Schema | Widget |
| --- | --- |
| `string` | Single line |
| `string` + `x-widget: text` | Multi-line |
| `string` + `enum` | Dropdown |
| `string` + `format: date-time` | Date and time picker |
| `string` + `x-widget: colour` | Colour swatch |
| `string` + `x-widget: image` | Image path with thumbnail |
| `string` + `x-widget: file` | File path with dialog |
| `integer` or `number` | Number box with min, max, step |
| `boolean` | Toggle |
| `object` | Folding group |
| `array` | Rows with add, remove, reorder |
| `array` of `object` | Repeated sub-forms |
| `x-widget: separator` | Titled rule, no value |

A separator is a property with no data value. Validation skips it.

### Unsupported keywords

Keywords outside the list above are ignored, not an error. The app shows one warning
banner that names them. They stay in the file when the schema is saved.

## How the author gets a schema

Three steps, cheapest first.

1. **Guess it.** Open any `.json` file. The app reads the types and builds a form at once.
   No authoring at all.
2. **Tune one field.** Click a field in the form. A side panel shows label, description,
   widget, default, and required. Editing it rewrites that one node in the schema `JsonNode`,
   then rebuilds that one field view model. Edit mode opens the same panel with the contract
   settings read only.
3. **Design mode.** Add, remove, rename, reorder, and nest fields on the form itself.

The mode is app wide, held by the shell, and pushed down to every open document. An editor
who never opens design mode sees no authoring tool anywhere, on any tab.

Steps 2 and 3 need no new machinery beyond the edit target and the batch. The schema is
already a `JsonNode`, and the form already rebuilds a subtree on a structural change.

One case is refused: dragging a field across the boundary of a repeated sub-form. The items
share one template, so crossing it is a migration, not a move. See docs/DESKTOP-PLAN.md.

### Mode boundary

- Edit mode writes data freely. In the schema it writes `title` and `description`, nothing else.
- Design mode writes either target without restriction.
- A schema keyword outside that pair changes what the file must hold, so an outside reader of the file can break. That is the risk the boundary removes.
- `x-widget` and `x-hidden` stay in design mode. A widget change can turn a field into a separator, which drops the data value, and hiding a required field leaves the editor unable to fill it.
- An object property is shape. Only design mode adds, removes, renames, or moves one, so the answer to which mode never depends on what the file has been through.
- The reach decides what a key edit writes, not who may make it. A key the schema names is written there, so every row sharing that shape follows. A key it does not name lands in the data alone, because writing the schema would turn a reading of the file into a contract.
- A move carries a key between two objects, and a drag is how it is made. One gesture, one mode.
- An array item is data. Both modes add, remove, and reorder rows, because filling a list is the editor's daily job.
- One gate on `DocumentViewModel` refuses a schema write the mode does not allow. Every settings control and every structural command routes through it, so no view can forget the rule.
- A refused write returns false rather than throwing. The gate is the rule and a disabled control is only the hint.

## Validation

A pure function. Data plus schema in, an error list out. No observers and no framework.

- One field on each edit, for the inline message under that field.
- The whole document on load and on every change, for the problems panel.
- A rule can break away from the edit, so the panel is rebuilt, never patched.
- Typing is debounced, so a walk of the document costs one pause, not one keystroke.

### Problem naming

A raw pointer does not say which field broke. Every problem carries a name instead.

- The field is named by its schema label, falling back to its key.
- Above it sits the trail of named steps, rooted at the file name.
- A list step is named by its row, the same rule the breadcrumb uses.
- The pointer stays on the row as a tooltip, for anyone editing the file by hand.
- A hidden field leaves the form but still validates and still lists in the panel.

### Refusals

A refusal is not a problem. The panel lists what the file holds, not what a click failed
to do.

- A problem is a state. The file is wrong until the value is fixed, and its row opens the
  field it names.
- A refusal is an event. Nothing was written, so there is nothing to open and nothing to
  clear.
- A refusal never joins the problems list. The list closes the save door when the guard is
  set to block, so a refused click would stop a save it has no business stopping.
- A refused setting speaks in the settings panel. A refused drag speaks in the status bar,
  because a drag in the air has no box to speak from.

## UI layer

The form is built at run time, but no binding is dynamic.

- One view model type per editor.
- An `ItemsControl` holds them. Avalonia matches the template by view model type.
- Every template sets `x:DataType`. All bindings compile. No `ReflectionBinding`.

A field view model holds its JSON Pointer. It reads the DOM directly, so there is no
cached value and no sync bug. It writes only through `Document.Set`, never straight
into the DOM, so undo and validation see every edit. It refreshes when `Changed`
reports its pointer.
A structural change rebuilds the child view models of that array or object only.

### Form depth

- An object shows inline as a folding group, at any depth.
- An array of scalars shows inline as rows, at any depth.
- An array of objects shows one row per item. The top list of a page opens its picked row in a
  detail pane beside the rows. A list inside a row folds its picked row open under the bar.
- Indent stops growing past the third level, and so do the rows. A list whose rows sit deeper
  draws its bars and no fields, and a bar there opens the row on a page of its own.
- A pick never leaves the page. A control on the row bar dives, and only that.

`DocumentViewModel` holds the pointer the form is showing, empty for the root. A breadcrumb
above the form walks back up, and a step beside it takes the page above. The explorer tree
reads the same pointer, so navigation needs no second mechanism.

`Reveal` drives that rule from a pointer instead of a click. It returns to the root and walks
down: groups unfold, a list opens the row that holds the field, and a row too deep to fold
takes a page of its own with the walk starting again from there. A problem row calls it, so a
broken rule always lands on its field. An explorer pick calls `RevealOnPage`, which is the same
walk with the dive left out.

### Explorer tree

The tree shows the file, not the schema, so a key no schema describes still gets a row.

- A row is built from the DOM and re-reads its own value, the same way a field does.
- A scalar edit refreshes one row. Anything that changes the shape rebuilds the tree.
- Which rows are open is held by pointer, so a rebuild keeps the shape the user left.
- Picking a row opens its field on the page the row is already on, and climbs when the field
  sits above that page. A row of an object list carries its own dive, because a pick never dives.
- A broken rule marks its row, from the same list the problems panel is built from.
- The eye writes `x-hidden` in the schema. Only an object key carries one, because an array
  row shares the item schema and hiding it would hide every row.
- Showing a field drops the keyword rather than writing `false`, so the author's schema file
  gains nothing it did not need.

The tree view is also the editor for a file with no schema. One component, two uses.

## Native AOT

Native AOT is a hard commitment, from the first release. There is no fallback.

What it buys: the app opens in about a fifth of the time, and the binary is small.
It does not make the app run faster once open. Startup is the point.

What it costs: no reflection, anywhere. That cost is already paid. The DOM needs none,
the compiled bindings need none, and the typed view models need none. So the constraint
is close to free for this design.

Rules that follow from the commitment:

- A dependency that is not AOT clean does not go in. There is no exception.
- CI runs an AOT publish on Windows, macOS, and Linux. A red job blocks the merge.
- Build new `JsonNode` values from JSON text, not from a CLR object. `JsonValue.Create<T>`
  can warn when trimming. Parsing a literal never does.

### What AOT means for plugins

AOT forbids one plugin style: loading a .NET assembly into the process at run time.
There is no JIT to compile it with. Out-of-process plugins, WebAssembly modules, and
native libraries all still work.

That is the right trade for a data editor. An in-process plugin holds a direct reference
to the document `JsonNode`, so it can skip the four mutators. Undo would miss the change
and validation would never run. An out-of-process plugin has no such reference. It can
only send a message, which we apply through the same four mutators. It also cannot crash
the app or ignore the local-only rule.

It also keeps the public surface small. In-process plugins would freeze `Document` and
`FieldSchema` as a binary contract we could never refactor.

One case does lose out: a plugin that draws its own field widget. That cannot cross a
process boundary. For now a new widget is one view model plus one template, so a pull
request is cheaper than a plugin API.

### The exit

The AOT decision is reversible in the cheap direction. Removing `PublishAot` is one line,
and every rule above still holds under JIT. Adding AOT later would not be cheap.

Reopen this only when three separate people ask for a widget that does not belong in the
main app. Until then, add the widget.

## Known limits

- A number the user edits may lose its form, so `1.0` can save as `1`. Numbers nobody
  edits round trip exactly.
- Comments are read and dropped.

## Open items

- Where a shared schema lives when many data files use one schema.
