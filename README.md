# claude-plugins

Personal [Claude Code](https://claude.com/claude-code) mods.

## Install

One mod, in one step:

```
/plugin install statusline --marketplace sidhantunnithan/claude-plugins
```

Or add the marketplace once, then install any mod from it:

```
/plugin marketplace add sidhantunnithan/claude-plugins
/plugin install <mod>@jindan
```

## Mods

| Mod | What it does |
| --- | --- |
| [`statusline`](./statusline) | Status line in the prompt footer. At the left, the model (`Opus 5.5 (1M context)`) and working directory (`~/Projects/foo`, cut from the left past 40 characters), then the 5h rate-limit window as a thin blue bar with its percentage and reset time (`5h ━━━━━━━━━━ 47% » 17:05`, or `17:05 (EDT)` in a chosen zone; left out off a subscription). At the right, a context window bar (`▰▰▰▰▰▰▱▱▱▱▱▱▱▱▱▱▱▒▒▒ 32%`) coloured by what fills the context. **simple** (default): grey for system (prompt, tools, MCP, commands), blue for custom (agents, memory files, skills), yellow for messages. **granular**: each category in its `/context` colour. Free space is `▱`, the autocompact buffer `▒`; the percentage is green below 60%, yellow below 80%, red above. A shorthand line under the bar names each segment (`sys 16k · custom 3k · msgs 92k`). In `/config`: Colour mode; Show model / Show directory / Show context bar / Show 5h limit bar; and 5h reset time zone (picked from a list of every tz-database zone, such as `America/New_York`; `Host`, the default, means the machine's own zone; any other zone is named after the time, or shown as its offset such as `GMT+9` when it has no English abbreviation). |
| [`tmux-session-rename`](./tmux-session-rename) | Names the tmux window after the conversation. `/rename <name>` renames it at once; a bare `/rename` takes the name Claude generates; resuming a named session (`--resume`, `--continue`) names it as the session starts. When the session ends (exit or `/clear`) the window goes back to tmux's automatic name. Does nothing outside tmux; needs no `tmux.conf` changes. |
| [`prompt-store`](./prompt-store) | `/prompt-store` opens a panel of saved prompts. Each prompt is a `.md` file in `~/.claude/prompts/` (**User**) or `./.claude/prompts/` (**Local**); the panel always opens on User, and Tab in the filter switches between them. Typing goes into a filter field (fzf-style: the letters in order), and a letter typed while a row has the focus goes there too, so nothing leaks into the prompt box. The top match is highlighted; ↑↓ move the highlight (wrapping at the ends) and Enter inserts it into the prompt box at the cursor, or, when nothing matches, creates a prompt of that name. From the filter, `ctrl+x e` edits the highlighted prompt, `ctrl+x n` renames it in place and `ctrl+x d` deletes it; `ctrl+x u`, anywhere in the panel, undoes the last delete. Enter on a row opens its menu (Insert, Edit, Rename, Delete). Delete moves the file to the system trash (`gio trash`) and leaves an Undo row. Esc steps back out of a rename or menu, then closes. Edit and Create open the file in a tmux popup (`tmux display-popup`), since a mod cannot hand the terminal to another program, and the focus returns to the panel when the editor exits; outside tmux they show the file's path instead. In `/config`: Editor (`vi` by default, or `vim`, `nvim`, `nano`). |
| [`jindan`](./jindan) | The skills below, in one plugin. |

## Skills

Installed together with `/plugin install jindan@jindan`.

| Skill | What it does |
| --- | --- |
| [`cli-logging-style`](./jindan/skills/cli-logging-style) | `/jindan:cli-logging-style`, for scripts and CLIs that print progress: numbered steps whose spinner resolves in place to a `✓` line, dim ` · ` details, colored status glyphs (`✓` `–` `○` `↓` `⌕` `⟳` `⚠` `✗`, with an ASCII fallback), progress bars, summary and failure panels, hidden command output, logs on stderr so stdout stays machine-readable. Ships tested code to copy: `log.bash` (bash 3.2+) and `cli_log.py` (Python `rich`); other languages port the same look. Loads on its own when you ask for logging or progress output; no settings. |
| [`slashdocs-extras`](./jindan/skills/slashdocs-extras) | Additions to the stock `slashdocs` skill, kept out of the CLI-managed `SKILL.md` so `slashdocs skills update` cannot wipe them. Manual: load it with `/jindan:slashdocs-extras`. Prefers diagrams over walls of text in docs. References: `review-format.md` (handling a review round: in-page answer blocks, OPEN items, contents sidebar) and `attachments.md` (linking large files; the upload script `scripts/attach.sh` ships in the skill folder, the key stays in `~/.config/slashdocs/files.env`). |

## Adding a mod

1. Put it in its own folder with `.claude-plugin/plugin.json` and `hooks/`.
2. List it under `plugins` in `.claude-plugin/marketplace.json`.
3. `claude plugin validate .` and `claude plugin test <mod>`.

A skill goes in `jindan/skills/<name>/` instead; bump the version in `jindan/.claude-plugin/plugin.json`.
