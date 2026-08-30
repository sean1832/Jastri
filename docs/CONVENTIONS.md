# Jastri Conventions

ARCHITECTURE.md says what to build. This file says where code lives and what to call it.

## Folder layout

```
src/
  Jastri.Core/       flat
  Jastri.Desktop/    ViewModels/, Views/, Theme/, Assets/
  Jastri.Test/       flat
docs/                design docs
```

- Core stays flat. Everything in it serves `Document`. Add a folder only for a
  genuinely separate concern, never to sort files by kind.
- Desktop groups by role: view models under `ViewModels/`, XAML under `Views/`.
  Namespace follows folder: `Jastri.Desktop.ViewModels`.
- A field widget lives under `Fields/` in both `ViewModels/` and `Views/`, so a
  widget and its view sit at matching paths. A type either half shares stays in
  the parent folder, which the child namespace already sees.
- `Theme/` holds tokens and styles. `Tokens.axaml` is a `ResourceDictionary` of
  colours and sizes. A styles file has a `Styles` root and is loaded with
  `StyleInclude`. Mixing the two roots is the most common paste error.
- `Assets/` holds files that ship inside the binary, such as fonts.
- A view names classes. The theme names colours. A view holds no `StaticResource`
  brush and no literal colour.

## Type placement

- A file is named after its main type.
- A small supporting type lives in the file of the type that owns it. It moves out
  when a second file starts using it heavily.
- Machinery is `internal`. Public is only what Desktop must call.
- Extract a helper file when a self-contained concern makes its owner hard to
  navigate. No partial classes.

## Tests

- One test file per type, named `<Type>Tests.cs`.
- Split by feature with a suffix when one file grows unwieldy: `DocumentUndoTests.cs`.
- Method names read `Method_Scenario_Expectation`: `Resolve_BadPath_ReturnsNull`.

## Naming grammar

| Thing | Rule | Example |
| --- | --- | --- |
| Type | singular noun | `Document`, `FieldSchema` |
| Enum | singular noun, members are nouns or adjectives | `FieldKind.String` |
| Method | starts with a verb | `Set`, `Open`, `Validate` |
| Bool property | `Is`, `Can`, or `Has` prefix | `IsDirty`, `CanUndo` |
| Other property | noun | `Root`, `FilePath` |
| Event | past-tense verb | `Changed` |
| Parameter | camelCase, full words | `fromPointer` |
| Local | full words, no single letters | `itemIndex`, not `i` |

No abbreviations: `pointer`, never `ptr`. Acronyms the framework already spells
stay as-is: `Json`, `IO`.

## Spelling

- Australian English in docs, UI text, JSON vocabulary, and our identifiers:
  `x-widget: colour`, `ColourFieldViewModel`.
- Framework names keep the framework spelling.

## Code style

- File-scoped namespaces.
- A guard clause may drop braces for a single `return` or `throw`. Everything else
  gets braces.
- Every public type and member gets a one-sentence doc comment.
- A comment sourced from a spec, forum, or paper includes the URL.
