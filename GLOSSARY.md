# Jastri

Jastri edits JSON files through a form. These terms are used in the code, in the docs, and on screen.

## Data

**Value**:
One piece of JSON. It is a **Primitive value** or a **Structured value**.
_Avoid_: Node, element

**Primitive value**:
A text, number, boolean, or null. It holds no other **Value**.
_Avoid_: Single value, simple value, scalar
_Reference_: https://www.rfc-editor.org/rfc/rfc8259#section-1

**Structured value**:
An **Object** or a **List**. It holds other **Values**.
_Avoid_: Compound value, container
_Reference_: https://www.rfc-editor.org/rfc/rfc8259#section-1

**Object**:
A JSON object. It holds **Fields** in file order.
_Avoid_: Group, dictionary, map
_Reference_: https://www.rfc-editor.org/rfc/rfc8259#section-4

**List**:
A JSON array. It holds **Items** in file order.
_Avoid_: Array, collection
_Reference_: https://www.rfc-editor.org/rfc/rfc8259#section-5

**Field**:
A **Key** and its **Value**, inside an **Object**.
_Avoid_: Property, member, attribute

**Key**:
The name of a **Field** in the file.
_Avoid_: Property name

**Item**:
One **Value** inside a **List**.
_Avoid_: Element, row

**Entry**:
A **Field** of an **Object** or an **Item** of a **List**.
_Avoid_: Child, member

**Spacing**:
The spaces, line breaks, and comments around an **Entry** or inside a pair of brackets, exactly as the file has them.
_Avoid_: Trivia, whitespace

**Indentation**:
The spaces or tabs at the start of a line, one level for every pair of brackets around it. Part of the **Spacing**.
_Avoid_: Tab size, padding

**Minify**:
To put the data of a file on one line, without **Spacing**. This removes its comments.
_Avoid_: Compress, compact

**Blank**:
Said of a **Field** with nothing filled in.
_Avoid_: Empty, unset

**Required**:
Said of a **Field** that must not be **Blank**.
_Avoid_: Mandatory

**Unique**:
Said of a **Field** whose value no other item of the list may have.
_Avoid_: Distinct, primary key

**Problem**:
What does not fit the settings of its place, such as a number above its max, or what keeps a **Draft** from being JSON. It never blocks typing. Only a **Draft** blocks saving.
_Avoid_: Error, violation
_Reference_: https://code.visualstudio.com/docs/editing/editingevolved#_errors-warnings

## Structure

**Field type**:
What the user picks when adding a **Value**, such as Colour. Several field types can store the same kind of JSON.
_Avoid_: Widget, control

**Integer**:
A number without a fraction, such as 5 or 5.0. A setting can limit a number to integers.
_Avoid_: Whole number, int
_Reference_: https://json-schema.org/draft/2020-12/json-schema-core

**Text type**:
A **Field type** derived from Text: Multiline, Date and time, Colour, URL, File path, Choice, or ID. The file holds plain text for each of them.
_Avoid_: Advanced type, subtype, format

**Eyedropper**:
The tool that takes a colour from any pixel on the screen. It is a button in the colour picker.
_Avoid_: Colour picker, pipette, sampler
_Reference_: https://developer.mozilla.org/en-US/docs/Web/API/EyeDropper_API

**URL**:
A text that holds the address of a web page. It starts with `http://` or `https://`.
_Avoid_: Link, URI, hyperlink
_Reference_: https://url.spec.whatwg.org/

**File path**:
A text that tells where a file is on the computer. It is a **Relative path** or a **Full path**.
_Avoid_: Location, link, file name

**Relative path**:
A **File path** that starts at the folder of the JSON file, such as `images/cup.png`.
_Avoid_: Local path, short path
_Reference_: https://learn.microsoft.com/en-us/dotnet/standard/io/file-path-formats

**Full path**:
A **File path** that starts at a drive, at `/`, or at another computer, such as `D:\site\images\cup.png`.
_Avoid_: Absolute path, long path
_Reference_: https://learn.microsoft.com/en-us/dotnet/standard/io/file-path-formats

**Network path**:
A **Full path** to a file on another computer, such as `\\server\photos\cup.png`.
_Avoid_: UNC path, remote path, share
_Reference_: https://learn.microsoft.com/en-us/dotnet/standard/io/file-path-formats#unc-paths

**ID**:
A text that names one **Object** and no other, such as an **Item** of a **List**. It is a UUID, a ULID, or a Nano ID.
_Avoid_: GUID, key, primary key
_Reference_: https://www.rfc-editor.org/rfc/rfc9562

**Item type**:
What the **Items** of a **List** are: mixed, one **Field type**, or one **Template**.
_Avoid_: Element type

**List of** a type:
A **List** whose **Items** all have one **Item type** and share their settings, such as a List of Text.
_Avoid_: Homogeneous list, typed list, uniform list

**Mixed list**:
A **List** whose **Items** may each have another type, such as `["apple", { "name": "pear" }]`.
_Avoid_: Heterogeneous list, any list

**Template**:
A named **Object** or **List**, copied to make new **Items**.
_Avoid_: Preset, model

**Copy**:
An **Object** or **List** that follows a **Template**, such as an **Item** of a **List of** it.
_Avoid_: Instance, follower

**Clip**:
A value that was cut or copied, with its **Key** and settings, ready to paste.
_Avoid_: Copy, snippet

**Missing field**:
A **Field** of the **Template** that its **Item** does not have.
_Avoid_: Absent field, unset field

**Extra field**:
A **Field** that the **Template** of its **Item** does not have.
_Avoid_: Unknown field

**Shape**:
The settings of one place in the data, such as its **Field type** and **Item type**.
_Avoid_: Schema, definition

**Formula**:
A setting that calculates a number or a boolean from other **Fields**, such as `price * quantity`.
_Avoid_: Expression, script, computed field
_Reference_: https://support.microsoft.com/en-us/office/overview-of-formulas-in-excel-ecfdc708-9162-49e8-b993-c311f47ca173

**Operator**:
A part of a **Formula** that says how to combine the values beside it, such as `+` or `and`.
_Avoid_: Sign, symbol
_Reference_: https://en.wikipedia.org/wiki/Operator_(computer_programming)

**Aggregate function**:
A function of a **Formula** that takes the values of a list and gives one number, such as `sum`.
_Avoid_: List function
_Reference_: https://en.wikipedia.org/wiki/Aggregate_function

**Index**:
The place of an **Item** in its **List**, counted from 0, such as the 2 in `lines[2]`.
_Avoid_: Position, item number
_Reference_: https://en.wikipedia.org/wiki/Zero-based_numbering

**Lookup**:
The part of a **Formula** in square brackets that finds one **Item** by the values of its **Fields**, such as `[name: "Coffee"]`.
_Avoid_: Filter, query, link
_Reference_: https://support.microsoft.com/en-us/office/xlookup-function-b7fd680e-6d10-43e6-84f9-88eae8bf5929

**Result**:
The value that a **Formula** gives. The data file holds it as a plain number or boolean.
_Avoid_: Output, computed value

**Lock**:
A setting of a file that stops changes to **Keys**, types, and **Templates**.
_Avoid_: Read-only, protection

## Editing

**Tab**:
An open file in the bar at the top of the window. One tab at a time is on screen.
_Avoid_: Page, buffer
_Reference_: https://code.visualstudio.com/docs/getstarted/userinterface

**Menu bar**:
The File, Edit, View, and Help menus at the left of the **Title bar**.
_Avoid_: Tabs, main menu
_Reference_: https://www.w3.org/WAI/ARIA/apg/patterns/menubar/

**Title bar**:
The top row of the window. It moves the window and holds the **Menu bar** and the buttons that minimise, maximise, and close it.
_Avoid_: Header, caption
_Reference_: https://learn.microsoft.com/en-us/windows/apps/design/basics/titlebar-design

**Problems panel**:
Every **Problem** of the file, below the form.
_Avoid_: Error list, status bar
_Reference_: https://code.visualstudio.com/docs/editing/editingevolved#_errors-warnings

**JSON view**:
The text of the file, which can be edited beside the form or in its place.
_Avoid_: Source view, raw view, code view

**Collapse**:
To close an **Object** or **List** in the form or in the **JSON view**, so that it takes one row or line. To **expand** opens it again. The code calls a collapsed part of the text a fold.
_Reference_: https://codemirror.net/6/docs/ref/#language.codeFolding

**Draft**:
Text in the **JSON view** that is not JSON yet, such as `{ "port": `.
_Avoid_: Invalid text, broken text

**Search result**:
A **Field** or **Item** whose **Key** or **Primitive value** contains the searched text. In the JSON view, a place in the text that matches it.
_Avoid_: Match, hit

**Active row**:
The last picked of several selected rows. It has the focus.
_Avoid_: Current row, primary row

**Side panel**:
The settings of the selected **Fields** or **Items**, at the right of the window. For one of them, its name and value too. It follows the selection.
_Avoid_: Inspector, drawer, sidebar
_Reference_: https://code.visualstudio.com/docs/getstarted/userinterface

**Navigation panel**:
The **Outline** and every **Template** of the file, at the left of the window.
_Avoid_: Template manager, library, sidebar

**Outline**:
Every **Object** and **List** of the file or of the **Template** on screen, as a tree. A click on one goes to it in the form.
_Avoid_: Table of contents, document map, navigator
_Reference_: https://code.visualstudio.com/docs/getstarted/userinterface

**Drag handle**:
The six dots at the left of a row. Dragging them moves its **Field** or **Item**, and a click on them opens the row menu.
_Avoid_: Grip, gripper, mover

**Drop indicator**:
The line that shows where a dragged row will land.
_Avoid_: Insertion line, placeholder, guide

**Pinned heading**:
The names at the top of the form that tell which **Object** or **List** the user is in, after the ones around it. They show once their headings are out of view.
_Avoid_: Sticky header, breadcrumb, path bar

**Visit**:
One stay in a box, from entering it to leaving it. All typing in one visit is one undo step.
_Avoid_: Session, transaction

**Preference**:
A choice of the user about Jastri itself, such as the theme or a shortcut. It applies to every file.
_Avoid_: Setting, option, config

**Sidecar**:
A file beside a data file that holds its **Templates** and settings, such as `menu.json.jastri`.
*Avoid*: Companion file, metadata file

**Schema file**:
JSON in a subset of JSON Schema that holds **Templates** and settings. A **Sidecar** is one.
_Avoid_: Metadata file, definition file
_Reference_: https://json-schema.org/draft/2020-12/json-schema-core

**Keyword**:
A **Field** of a **Schema file** that holds one setting, such as `minimum`.
_Avoid_: Attribute, option
_Reference_: https://json-schema.org/draft/2020-12/json-schema-core

**Project folder**:
A folder opened in Jastri. It holds `.jastri/`, and its files share **Templates**.
*Avoid*: Workspace, root

**Stamp**:
The modified time and size of a file. A different stamp means another program changed the file.
*Avoid*: Version, hash, checksum
