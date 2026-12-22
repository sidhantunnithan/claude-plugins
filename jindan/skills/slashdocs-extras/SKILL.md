---
name: slashdocs-extras
description: Additions to the stock slashdocs skill (diagrams over text, review-round format, attaching large files). Use alongside the slashdocs skill.
disable-model-invocation: true
---

# slashdocs extras

Use these together with the stock `slashdocs` skill.

In docs, prefer diagrams (Mermaid or inline SVG, text kept selectable) over walls of text for anything complex: architecture, flows, sequences, comparisons.

Every doc gets a left-hand contents sidebar (sticky `nav.toc` beside `main` in a `div.layout` grid, one numbered entry per `h2`), not only during review rounds. Use the starter CSS and skeleton in `references/review-format.md`.

Read the reference that matches the task:

- `references/review-format.md`: handling a review round: reading comments, in-page answer blocks, OPEN items, contents sidebar, closing out.
- `references/attachments.md`: linking large files (archives, logs, datasets, recordings, binaries) instead of embedding them. Upload with `sh ${CLAUDE_PLUGIN_ROOT}/skills/slashdocs-extras/scripts/attach.sh <file> [expiry-days]`; it prints the download URL.
