# Jastri Conventions

ARCHITECTURE.md says what to build. This file says where code lives and what to call it.

## Folder layout

```
src/
  main.ts            starts the app
  App.svelte         picks the page to show
  app.css            Tailwind theme
  lib/disk/          calls to Rust
  lib/formula/       plain TypeScript
  lib/code-editor/   plain TypeScript
  lib/document/      plain TypeScript
  lib/form/          Svelte components
  lib/json-view/     Svelte components
  lib/window/        Svelte components
  lib/controls/      Svelte components
  lib/icons/         Svelte components
src-tauri/src/       Rust
docs/                design docs, and guides for setup and release
docs/images/         pictures in the README
docs/milestones/     features of each milestone, one file per minor version
examples/            JSON files to try the app with
licenses/            licence texts that libraries lack, and the script that collects them all
scripts/             scripts that npm runs, such as the one that builds the installers
website/             public website, with the editor as a demo. It may import from src/, never the other way round
prototypes/          local only, not in git
```

- One concept per file. The file is named after the concept.
- Each folder stays flat until it is hard to scan.
- A helper lives beside its only caller. There is no `utils`, `helpers`, or `common`.
- A component used by one parent sits beside that parent. It moves to `controls/` once it is plain and used in several places.
- Imports follow the table in ARCHITECTURE.md. An import the other way is a design fault.

## File names

| Thing | Rule | Example |
| --- | --- | --- |
| Svelte component | PascalCase | `ValueRow.svelte` |
| Icon in `icons/` | kebab-case, as in Lucide | `replace-all.svelte` |
| TypeScript | kebab-case | `field-types.ts` |
| TypeScript with runes | kebab-case, `.svelte.ts` | `open-file.svelte.ts` |
| Test | the file it tests, `.test.ts` | `edits.test.ts` |
| Rust | snake_case | `text_file.rs` |

## Names

- Use the words of [GLOSSARY.md](../GLOSSARY.md), in code and on screen. A new term goes there first.
- Use the standard software term for a control or setting. Never invent a name when a common one exists.
- Spell words out: `pointer`, not `ptr`. `Json` and `Id` stay short.
- Put the unit in the name: `delayMilliseconds`, `sizeBytes`.

| Thing | Rule | Example |
| --- | --- | --- |
| Type | singular noun | `Template`, `Shape` |
| Function | starts with a verb | `renameField`, `readJson` |
| Boolean | `is`, `has`, or `can` | `isLocked` |
| Callback prop | `on` and a verb | `onSelect` |

One verb has one meaning:

| Verb | Meaning |
| --- | --- |
| `read` | file or text in, value out |
| `write` | value in, file or text out |
| `build` | make a new value from inputs |
| `find` | search, may return nothing |
| `resolve` | optional or unclear in, definite out |

## Spelling

- Australian English in docs and on screen: "Colour".
- American English in code, comments, and schema keys: `color`.

## Messages

- An error reads `<subject> must <constraint>`: "Name must be unique in its object."
- A range reads as an interval: "Posts per page must be in [1, 50]."
- Text for the user sits beside the behaviour it describes.
- News that the user may miss is a toast, which goes by itself: "note was added to Dish." What the user has to handle is a bar at the top or a dialog, which stays.

## TypeScript

- Strict mode. No `any`. Check unknown input where it enters.
- Named exports only. Export what another file needs and nothing else.
- Data is `readonly` interfaces and plain functions. A class only holds state that changes, such as `OpenFile`.
- Branch on `kind` with a `switch`. The `default` fails to compile when a case is missing.
- Return early. Nest two levels at most.
- Every exported symbol has a doc comment that says what it is, not what it does: `Object or list that directly holds a value.`
- The doc comment of a function also covers every parameter and the return value.
- A comment says what in a few words. Code or values from elsewhere name their URL.
- Code that is not for the release, such as a timer, sits behind `import.meta.env.MODE !== "production"`. The release build drops it.

## Svelte

- Runes only: `$state`, `$derived`, `$props`. No stores, no `createEventDispatcher`.
- Props go down, callbacks go up. No `setContext`.
- `$derived` for anything computed. `$effect` only to reach something outside Svelte, such as focus or scroll.
- A document is held in `$state.raw`. It is replaced, never changed in place.
- Every `{#each}` over values is keyed by id.
- State lives in the lowest component that needs it. State that must survive a redraw lives in `OpenFile`.
- Logic that can be tested without a component lives in a `.ts` file.

## Style

- Tailwind classes in the markup.
- Start with a theme colour, such as `bg-muted`. It follows light and dark by itself.
- A palette colour, such as `bg-blue-500`, is for a deliberate exception. Give it a `dark:` pair when it needs one.
- Text uses one of the four sizes below. No sizes in brackets, such as `text-[15px]`.
- Emphasis is `font-semibold`. `font-medium` looks like normal text in Segoe UI, the Windows font.
- A component in `controls/` takes a `class` prop. `tailwind-merge` lets the passed class win over the default.
- A button or list inside an input goes in the `controls` snippet of `Input`, never on top of the input.
- An icon comes from Lucide. One that Lucide lacks comes from [Codicons](https://github.com/microsoft/vscode-codicons), the icons of VS Code, as a component in `icons/`. It keeps the drawing and names the source and the license. It is named and used like those of Lucide: `import ReplaceIcon from "../icons/replace.svelte"`. No other component holds the drawing of an icon.
- A tooltip is `data-tooltip` on the element, never `title`. `HoverTooltip` shows it. A shortcut goes in `data-tooltip-keys`, not in the text. The keys of a command come from `getShortcutHint`, never typed out, as `data-tooltip-keys={getShortcutHint("save")}`. A new command gets a line in `controls/shortcuts.ts`. It opens above the element, or to its left with `data-tooltip-side="left"`, as for a choice in a list. The tooltip is not a name for screen readers, so an icon needs an `aria-label` too.
- Scroll bars get their look once, in `controls/scroll-bar.css`. Never set `scrollbar-color` or `scrollbar-width: thin`, as either brings back the scroll bar of the system. `scrollbar-width: none` is fine.
- A panel is `bg-background rounded-panel border`, `gap-frame` apart from the next one. A box inside a panel uses `rounded-md` or `rounded-sm`.
- Repeated markup becomes a component. `@apply` is not used.
- A `<style>` block is for what Tailwind says badly.
- Every control works with the keyboard and has a name for screen readers.

| Text size | Pixels | Use |
| --- | --- | --- |
| `text-xs` | 12 | Buttons, menu headings, tooltips, status bar |
| `text-sm` | 13 | Everything else. Set on the page, so it needs no class |
| `text-base` | 15 | Title of a dialog or box |
| `text-lg` | 18 | Heading of a page or section |

## Rust

- A command is a thin function. The work sits in a plain function that tests can call.
- A command returns a `Result`. The error is an enum the frontend can branch on, not a sentence.
- No `unwrap` or `expect` outside tests and startup.
- `cargo fmt` and `cargo clippy` pass with no warnings.

## Tests

- `document/` and `formula/` are tested in full with Vitest, with no window.
- Rust file code is tested against real temporary folders.
- Components are tested through what the user does and sees, for flows that can break.
- A test name is a sentence about behaviour: "keeps key order when a field is renamed".
- A fixed bug gets a test that failed before the fix.

## Dependencies

- A dependency goes in when it saves more code than it adds to learn.
- Prefer an official Tauri plugin over our own native code.
- Nothing that contacts the web while the app runs.
