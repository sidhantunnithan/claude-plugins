---
name: cli-logging-style
description: House style for human-friendly CLI/script logging - numbered step spinners that resolve to ✓ lines, dim details, colored status glyphs, progress bars, failure/summary panels, stderr-for-logs. Use whenever writing or restyling a script, CLI tool, downloader, pipeline or installer that prints progress or status, in any language (Python rich, Go, Rust, Node, shell), even if the user just says "add nice logging" or "make the output prettier".
---

# CLI log style

Logs are for humans on **stderr**; stdout carries only the machine result (a URL, path, JSON). That keeps `$(tool)` and pipes clean.

## Vocabulary

| Glyph | Color | Meaning |
|---|---|---|
| `›` | bold cyan | step in progress (spinner) |
| `✓` | green | step done |
| `↓` | cyan | transfer starting |
| `⌕` | cyan | scan / audit / verify |
| `⟳` | yellow | retry (state attempt `n/N`, reason, delay) |
| `⚠` | yellow | warning or interruption |
| `✗` | red | failure |

## Rules

1. **Number steps** `i/N`, dimmed. Same text in progress and done form: `› 2/4 fetching manifest` → `✓ 2/4 fetching manifest · 5 items`.
2. **Details after ` · `, dimmed**; highlight key values (ids, hosts) in cyan, filenames in bold.
3. **Spinner only for waits** (network, scans). It must resolve to a ✓ line; never leave a spinner dangling on error.
4. **Progress bar** for byte/item transfers: description, bar, done/total, speed, ETA. Verify the final count vs. expected total and fail on mismatch (truncation).
5. **Panels for terminal states only**: a header panel (what's being processed), a green `saved` summary (path, size), a red `failed` panel (message). Mid-run output stays one line per event.
6. **Retries are one yellow line**, not a stack trace: `⟳ attempt 1/3 failed: <reason> · retrying in 2s` (N = total attempts); raise on the last attempt. The step keeps its number; the retry is its own line.
7. **Escape untrusted text** (server messages, filenames, URLs) before printing so markup or ANSI codes in it can't restyle or spoof output.
8. **Exit codes**: 0 ok, 1 failure, 130 on Ctrl-C (print `⚠ interrupted`, no traceback). Unexpected exceptions get a traceback; expected ones get a red panel.
9. **Degrade gracefully**: no color/animation when stderr isn't a TTY or `NO_COLOR` is set. Then print only the resolved lines (`✓`, `⟳`, `✗`), skip `›` and bar redraws (log a bar at most at start/end), and draw panels as plain text. Timestamps are optional; the Python sketch's `console.log` adds them, which is fine. Support a `--dry-run` that logs steps but skips side effects.
10. Keep lines short and lowercase-ish; one event per line; no emoji beyond the glyphs above.

## Python `rich` sketch

```python
from rich.console import Console
from rich.markup import escape
console = Console(stderr=True, highlight=False, log_path=False)  # log_path off: no file:line noise
N = 4

def step(i, text):            # spinner context manager
    return console.status(f"[bold cyan]›[/] [dim]{i}/{N}[/] {text}", spinner="aesthetic")

def done(i, text, detail=""):
    console.log(f"[green]✓[/] [dim]{i}/{N}[/] {text}" + (f" [dim]· {detail}[/]" if detail else ""))

with step(1, f"fetching [cyan]{escape(name)}[/]"):
    ...
done(1, "connected", f"etag [cyan]{etag}[/]")
```

- Transfers: `Progress(TextColumn, BarColumn(bar_width=None), DownloadColumn(), TransferSpeedColumn(), TimeRemainingColumn(), console=console)`.
- Panels: `Panel(..., title="[bold green]saved[/]", border_style="green", expand=False)`; red for `failed`; `Panel.fit` cyan for the header.
- `console.print(...)` for panels, `console.log(...)` for timestamped event lines. Real result goes through plain `print()` to stdout.

## Other languages

Same shape, different libs: Go (`pterm`, `lipgloss` + `bubbles/spinner`), Rust (`indicatif` + `console`), Node (`ora`, `chalk`, `cli-progress`), shell (`printf '\033[32m✓\033[0m ...' >&2`, gate on `[ -t 2 ]`). Reproduce the glyph table, step numbering, ` · ` detail suffix and stdout/stderr split; the library is incidental.
