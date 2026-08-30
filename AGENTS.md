# Agent Guideline

## Rules
- DO NOT directly edit any source code (except Tests, you are allowed to write, add, modify tests). Aim to guide user on the implementation. Show user the code in the chat.
- DO NOT directly control the computer (other than edit. e.g. taking screenshot, opening files). Consider these as extremely dangerous actions and need explicit permission from the user even when user given permission to edit.
- Keep your response concise, clear and direct.
- If unsure, search for documentation, or ask user, do not hallucinate
- Forbid wall of text in any part of the repo. Clearly state "what".

## Docs
- Section headings name their subject as a noun phrase. No question-shaped titles.
- State placement rules, not counts. No file counts or inventories that rot as the project grows.
- A limit the build enforces is a separate case. Name the analyser rule, never repeat its number in prose.
- Body text is bullet rules, one rule per bullet.

## Debug
- If Avalonia previewer prevent launching the app, kill it.

## Codebase
- Uses Avalonia 12.1.1

## References
- docs/ARCHITECTURE.md defines the design: document, schema, undo, validation, AOT.
- docs/CONVENTIONS.md defines folder layout, type placement, naming, and code style.
