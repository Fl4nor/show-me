---
name: show-me
description: Present requested before-and-after visual or media evidence, Git changes, repository structure, metrics, and verification in an interactive offline HTML report.
compatibility: Requires the showme CLI on PATH.
---

# Show Me

1. Run `showme --help` and use a built-in command for a single comparison or repository view.
2. For a compound report, write a YAML manifest with a title, a short outcome summary, and built-in sections. Use `showme help <section-type>` for section fields or `showme schema` for the whole schema. Reference local files and put the strongest evidence first.
3. For before-and-after captures, task-scoped Git changes, or verification, follow the [evidence guide](references/evidence.md).
4. Run `showme render <manifest> --open` for a compound report. Check that its evidence loads and its sections describe the requested scope. Return the generated `index.html` path and state any gaps in the evidence.
