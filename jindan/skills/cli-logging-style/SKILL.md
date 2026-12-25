---
name: cli-logging-style
disable-model-invocation: true
description: House style for human-friendly CLI/script logging - numbered steps whose spinner resolves in place to a ✓ line, dim details, colored status glyphs, progress bars, saved/failed panels, hidden command output, logs on stderr. Includes ready-made, tested logging code for bash and Python. Use whenever writing or restyling a script, CLI tool, downloader, pipeline or installer that prints progress or status, in any language (bash, Python, Go, Rust, Node), even if the user just says "add nice logging", "make the output prettier" or "this script is too noisy".
---

# CLI log style

A run should read like a short checklist: what is happening, what happened, and what to do if it broke.

```
yazi setup · installs yazi, its plugins and config

✓ 1/5 installing dependencies · unzip, 7zip · 12s
› 2/5 installing yazi
      ↓ yazi-x86_64.zip · 14.4 MB
      ✓ v26.9.1 · 6s
– 3/5 adding shell alias · already present
› 4/5 fetching config
      ⟳ attempt 1/3 failed: timed out · retrying in 2s
      ✓ 5 files · 3s
⠹ 5/5 syncing plugins

╭─ saved · 24s
│ ~/.config/yazi · 900K
╰─
```

```
✗ 3/5 fetching config

╭─ failed
│ could not reach example.com: timed out
│ fix · check the VPN, then run this again
╰─
```

## Start from the bundled code

Prompts, traps, redraws and untrusted text are easy to get subtly wrong, so copy the tested code instead of rewriting it. Read the file's header comment first; it shows the usage.

- **Bash:** `assets/log.bash`. Paste it into a script that must run alone (`curl | bash`), or source it when several scripts ship together. Drop the optional sudo and download sections if unused.
- **Python:** `assets/cli_log.py`, needs `rich`. If the project can't take a dependency, build the same look with the standard library.
- **Other languages:** same look, any library: Go (`lipgloss`, `bubbles/spinner`), Rust (`indicatif`, `console`), Node (`ora`, `picocolors`). Port the behavior from `log.bash`. A blocking call freezes the spinner, so run commands asynchronously (in Node, `spawn` rather than `execSync`).

When restyling, keep what the tool does: same files, same result on stdout. The rules under Behavior still apply where they change how it fails (timeouts, size checks, prompts that work when piped), because a clean-looking log over a silent failure is worse than a noisy one. Tell the user about each such change, and about a new dependency such as `rich`. If the project already has a logging helper, restyle that one rather than adding a second.

## Vocabulary

| Glyph | ASCII | Color | Meaning |
|---|---|---|---|
| `⠹` | `-\|/` | cyan | step in progress |
| `›` | `>` | cyan | heading of a step that has child lines |
| `✓` | `+` | green | step done |
| `–` | `-` | dim | step skipped, nothing to do |
| `○` | `o` | dim | step a dry run left out |
| `⚠` | `!` | yellow | warning, interruption, or a step only partly done |
| `✗` | `x` | red | failure |
| `↓` | `v` | cyan | transfer starting |
| `⌕` | `?` | cyan | result of a scan or check inside a step |
| `⟳` | `~` | yellow | retry |

Use the ASCII set when the locale isn't UTF-8. No emoji.

## Look

- **The spinner sits in the glyph column** and resolves in place, so nothing shifts when a step ends. Wait about 0.2s before drawing it, so quick steps don't flicker.
- **Step lines** are glyph, dim `i/N` (padded to the width of N, so text lines up), text, then details after a dim ` · `. The text is the same in progress and when done: `⠹ 2/4 fetching manifest` → `✓ 2/4 fetching manifest · 5 items`.
- **Child lines** (downloads, retries, warnings, scans, prompts) go under their step, indented to its text. They print before the step ends, so without a heading they would look like part of the step above. At the first child, print the step as a `›` heading; the step then resolves as the last indented line, showing only the detail and time (`✓ done` if there is neither). Steps without children stay on one line.
- **Color marks meaning, not decoration.** The line's text stays in the default color; glyphs carry the status color; details are dim. Inside a detail, key values (ids, versions, hosts) are cyan and filenames bold. Use only the 16 basic colors, and never set white, black or a background, so it works on light and dark themes.
- **Time** comes last, as `12s` or `1m 04s`, and only from 2s up.
- **Open with one plain header line**: bold title, dim purpose. **Close with one panel**: green for the result, red for a failure. Panels have a left rail only, because a right border breaks on long lines. Everything between is one line per event.
- **Wording:** lowercase, short, starts with an `-ing` verb. Shorten the home directory to `~`.

## Behavior

1. **stderr is for logs, stdout for the result** (a path, URL or JSON), so `$(tool)` and pipes stay clean. No result, no stdout.
2. **Hide the output of commands you run**, keep it in a log file, and show the last lines only when one fails. Close their stdin: a hidden prompt hangs forever, and under `curl | bash` they would read the script itself.
3. **Every step resolves**, including on errors (`✗`) and Ctrl-C (`⚠`, `interrupted`). Restore the cursor and stop background jobs on the way out.
4. **Stop the spinner before asking anything**, `sudo` included. Ask on `/dev/tty` when stdin may be the script. With nobody to ask (no terminal, `CI`), take the safe default and say so.
5. **Failures say what went wrong and how to fix it.** Expected ones get the red panel. Unexpected ones also get the traceback, or the failing line and the log's path.
6. **Exit codes:** 0 ok, 1 failure, 130 on Ctrl-C (no traceback).
7. **Transfers** show a bar with done/total, speed and ETA. Compare the final size with the expected one and fail on a mismatch, or a truncated file passes for a good one.
8. **Network calls time out** (10s to connect, 30s without data; 30s if the library has a single timeout), so a dead server becomes a failure instead of an endless spinner.
9. **Retries are one yellow line**: `⟳ attempt 1/3 failed: <reason> · retrying in 2s`, where 3 is the total number of attempts. Don't add retries the tool didn't have; the last failure is a normal failure.
10. **Untrusted text is cleaned before printing** (server messages, filenames, versions): strip escape sequences and control characters as well as the library's markup. Rich's `escape()` handles only markup.
11. **Color and animation are separate switches.** Color needs a terminal and is off with `NO_COLOR` or `TERM=dumb`; `FORCE_COLOR` turns it on, but `NO_COLOR` wins. Animation needs a terminal and is off with `CI` or `NO_ANIMATION` (screen readers handle redraws badly). Without animation, print only lines that stay. That is what agents, pipes and CI get by default, so they need no special flag.
12. **`--dry-run`** belongs in tools that change the user's system or data (install, delete, upload, edit config), also when you're only restyling one: log each step as `○`, do none of them, print nothing on stdout. Tools that only read, build or download into an output directory don't need it.
13. **Long steps show signs of life without a spinner**, or an agent or CI job takes them for hung and kills them. Once a step has run 10s, print its `›` heading, then `still working · 1m 00s` under it every minute. Quick steps stay on one line. The bundled code does this.
14. **`--yes`** belongs in tools that ask questions, so agents and scripts can agree without a terminal. It answers yes to all of them and logs each one.
15. **`--json`** belongs in tools whose result is more than a path or URL. Print one JSON object on stdout and keep the log on stderr as it is. On failure still exit 1, with `{"error": "..."}` as the object, so callers never have to parse the log.

## Before finishing

Run the tool, don't just read it: once in a terminal (or `script -qec '<cmd>' /dev/null`), once with `2>&1 | cat`, and once with a forced failure. Check that no spinner is left behind, stdout holds only the result, and the exit code is right.
