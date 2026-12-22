"""Step logging for CLIs, built on ``rich``. Copy into a project and import it.

Logs go to stderr; print the machine-readable result to stdout yourself.

    def main() -> None:
        log = CliLog(steps=2)
        log.header("demo", "fetches the manifest")
        with log.step("fetching manifest") as step:
            items = fetch()
            step.done(f"{len(items)} items, etag ", hl(etag))
        with log.step("downloading model") as step:
            with step.transfer("model.bin", total) as advance:
                for chunk in chunks:
                    advance(len(chunk))
        log.finish("saved", path_line(out))
        print(out)

    if __name__ == "__main__":
        run(main)

Text is passed as ``rich.text.Text``, never as markup, and every string goes
through ``clean``, so outside values can't restyle the terminal.
"""

import json
import os
import re
import sys
import time
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from pathlib import Path
from threading import Event, Thread, Timer

from rich.console import Console
from rich.live import Live
from rich.padding import Padding
from rich.progress import (
    BarColumn,
    DownloadColumn,
    Progress,
    TextColumn,
    TimeRemainingColumn,
    TransferSpeedColumn,
)
from rich.spinner import Spinner
from rich.text import Text
from rich.theme import Theme

# Rich shows transfer speed in red by default, which reads as an error here.
_THEME = Theme(
    {
        "progress.download": "default",
        "progress.data.speed": "dim",
        "progress.remaining": "dim",
    }
)
console = Console(stderr=True, highlight=False, emoji=False, theme=_THEME)
UNICODE = "utf" in (console.encoding or "").lower()
# Color is rich's call (NO_COLOR, FORCE_COLOR, TERM). Animation is separate.
ANIMATE = (
    sys.stderr.isatty()
    and os.environ.get("TERM") != "dumb"
    and not os.environ.get("CI")
    and not os.environ.get("NO_ANIMATION")
)

OPEN, OK, SKIP, DRY, DOWN, SCAN, RETRY, WARN, FAIL = "›✓–○↓⌕⟳⚠✗" if UNICODE else ">+-ov?~!x"
DOT = "·" if UNICODE else "-"
RAIL_TOP, RAIL, RAIL_END = ("╭─", "│", "╰─") if UNICODE else ("+-", "|", "+-")

_CONTROL = re.compile(r"\x1b\[[0-?]*[ -/]*[@-~]|[\x00-\x1f\x7f-\x9f]")
Part = str | Text


class CliError(Exception):
    """An expected failure, shown as a panel instead of a traceback.

    Parameters
    ----------
    message : str
        What went wrong.
    hint : str, optional
        How the user can fix it.
    """

    def __init__(self, message: str, hint: str = "") -> None:
        super().__init__(message)
        self.hint = hint


class _LoggedInterrupt(KeyboardInterrupt):
    """A Ctrl-C that a step has already reported."""


def clean(value: object) -> str:
    """Return `value` as text without escape sequences or control characters."""
    return _CONTROL.sub("", str(value))


def hl(value: object) -> Text:
    """Highlight a key value, such as an id, version or host."""
    return Text(clean(value), style="not dim cyan")


def fn(path: object) -> Text:
    """Highlight a file name, with the home directory shortened to ``~``."""
    text = clean(path)
    home = str(Path.home())
    if text.startswith(home + os.sep):
        text = "~" + text[len(home) :]
    return Text(text, style="not dim bold")


def path_line(path: Path) -> Text:
    """Return a summary line with a file's path and size."""
    return _join(fn(path), f" {DOT} {_size(path.stat().st_size)}")


def _size(count: float) -> str:
    for unit in ("B", "KB", "MB"):
        if count < 1000:
            return f"{count:.0f} B" if unit == "B" else f"{count:.1f} {unit}"
        count /= 1000
    return f"{count:.1f} GB"


def _join(*parts: Part, style: str = "dim") -> Text:
    text = Text(style=style)
    for part in parts:
        text.append_text(part) if isinstance(part, Text) else text.append(clean(part))
    return text


def _took(seconds: float) -> str:
    # Under 2s a duration is only noise.
    if seconds >= 60:
        return f"{seconds // 60:.0f}m {seconds % 60:02.0f}s"
    return f"{seconds:.0f}s" if seconds >= 2 else ""


def event(glyph: str, color: str, *parts: Part) -> None:
    """Print one log line, such as ``event(WARN, "yellow", "cache is stale")``.

    Inside a step it is a child line. The first one prints the step as a
    heading, and they and the result go under it, indented to the step's text.
    """
    if _current is not None:
        _current._open()
    _line(glyph, color, *parts)


def _line(glyph: str, color: str, *parts: Part) -> None:
    pad = _current.indent if _current is not None else ""
    console.print(Text.assemble(pad, (glyph, color), " ", _join(*parts, style="")), soft_wrap=True)


def panel(color: str, title: Text, *lines: Part) -> None:
    """Print a block with a left rail, for how a run ended."""
    console.print()
    console.print(Text.assemble((f"{RAIL_TOP} ", color), title), soft_wrap=True)
    for line in lines:
        console.print(Text.assemble((f"{RAIL} ", color), _join(line, style="")), soft_wrap=True)
    console.print(Text(RAIL_END, style=color))


class Step:
    """One numbered step. Create it with `CliLog.step`."""

    def __init__(self, number: str, text: str) -> None:
        self._label = Text.assemble((number, "dim"), " ", clean(text))
        self._under = " " * (len(number) + 3)
        self.indent = ""  # set once the step has child lines
        self._start = time.monotonic()
        self._resolved = False
        self._live: Live | None = None
        self._quit: Event | None = None

    def _spin(self) -> None:
        self.pause()
        if not ANIMATE:
            quit_ = Event()
            self._beat = Thread(target=self._heartbeat, args=(quit_,), daemon=True)
            self._beat.start()
            self._quit = quit_
        else:
            label = _join("working") if self.indent else self._label.copy()
            label.truncate(max(console.width - 3, 10))
            spinner = Spinner("dots" if UNICODE else "line", label, style="cyan")
            live = Live(
                Padding(spinner, (0, 0, 0, len(self.indent))),
                console=console,
                transient=True,
                refresh_per_second=10,
            )
            # Quick steps never flash a spinner.
            self._timer = Timer(0.2, live.start)
            self._live = live
            self._timer.start()

    def _heartbeat(self, quit_: Event) -> None:
        # Without a spinner a long step would look hung to an agent or in a CI
        # log, so it prints its heading after 10s and a line every minute.
        spent = time.monotonic() - self._start
        due = spent // 60 * 60 + 60 if self.indent else 10
        while not quit_.wait(max(due - spent, 0)):
            spent = time.monotonic() - self._start
            if self.indent:
                _line(" ", "dim", _join(f"still working {DOT} {_took(spent)}"))
            else:
                _line(OPEN, "cyan", self._label)
                self.indent = self._under
            due = spent // 60 * 60 + 60

    def _open(self) -> None:
        if self.indent or self._resolved:
            return
        spinning = self._live is not None or self._quit is not None
        self.pause()  # the heartbeat may have printed the heading by now
        if not self.indent:
            _line(OPEN, "cyan", self._label)
            self.indent = self._under
        if spinning:
            self._spin()

    def confirm(self, question: str, yes: bool = False) -> bool | None:
        """Ask a yes/no question on the terminal, even when stdin is a pipe.

        Parameters
        ----------
        question : str
            The question, without the ``[y/N]``.
        yes : bool, optional
            Answer yes without asking. Pass the tool's ``--yes`` flag.

        Returns
        -------
        bool or None
            The answer, or None if there was nobody to ask.
        """
        if yes:
            event(" ", "dim", _join(f"{question} yes (--yes)"))
            return True
        self._open()
        self.pause()
        answer: str | None = None
        if not (os.environ.get("CI") or os.environ.get("NONINTERACTIVE")):
            ask = Text.assemble(self.indent, ("?", "cyan"), f" {clean(question)} [y/N] ")
            try:
                if sys.stdin.isatty():
                    console.print(ask, end="")
                    answer = sys.stdin.readline()
                else:
                    with open("/dev/tty") as tty:
                        console.print(ask, end="")
                        answer = tty.readline()
            except OSError:
                pass
        if answer is None:
            event(" ", "dim", _join(f"{question} no terminal to ask on, assuming no"))
        self._spin()
        return None if answer is None else answer.strip().lower().startswith("y")

    def pause(self) -> None:
        """Stop the spinner. Call before prompting on the terminal."""
        if self._quit is not None:
            self._quit.set()
            self._beat.join()
            self._quit = None
        if self._live is not None:
            self._timer.cancel()
            if self._timer.is_alive():
                self._timer.join()
            self._live.stop()
            self._live = None

    def _resolve(self, glyph: str, color: str, *detail: Part, word: str = "done") -> None:
        self.pause()
        if self._resolved:
            return
        self._resolved = True
        took = _took(time.monotonic() - self._start)
        line = self._label.copy()
        rest: list[Part] = [_join(*detail), took]
        if self.indent:
            under: tuple[Part, ...] = detail or (word,)
            line, rest = _join(*under), [took]
        for part in rest:
            if part:
                line.append_text(_join(f" {DOT} ", part))
        _line(glyph, color, line)

    def done(self, *detail: Part) -> None:
        """Resolve as done, with an optional detail."""
        self._resolve(OK, "green", *detail)

    def skip(self, *detail: Part) -> None:
        """Resolve as skipped: there was nothing to do."""
        self._resolve(SKIP, "dim", *detail, word="skipped")

    def warn(self, *detail: Part) -> None:
        """Resolve as finished, but not fully."""
        self._resolve(WARN, "yellow", *detail, word="partly done")

    @contextmanager
    def transfer(self, name: str, total: int | None) -> Iterator[Callable[[int], None]]:
        """Show a progress bar and check the final size.

        Parameters
        ----------
        name : str
            What is being transferred.
        total : int or None
            Expected bytes, or None if the server didn't say.

        Yields
        ------
        Callable[[int], None]
            Call it with the number of bytes in each chunk.

        Raises
        ------
        CliError
            If the bytes received don't match `total`.
        """
        self.pause()
        size = f" {DOT} {_size(total)}" if total else ""
        event(DOWN, "cyan", fn(name), Text(size, style="dim"))
        if not ANIMATE:
            self._spin()
        got = 0
        bar = Progress(
            TextColumn(f"{self.indent} "),
            BarColumn(bar_width=24, style="dim", complete_style="cyan", finished_style="cyan"),
            DownloadColumn(),
            TransferSpeedColumn(),
            TimeRemainingColumn(),
            console=console,
            transient=True,
            disable=not ANIMATE,
        )
        with bar:
            task = bar.add_task("", total=total)

            def advance(count: int) -> None:
                nonlocal got
                got += count
                bar.advance(task, count)

            yield advance
        if total is not None and got != total:
            raise CliError(f"{name} is truncated: got {got} of {total} bytes", "run this again")
        self._spin()


_current: Step | None = None  # the running step, which owns new log lines


class CliLog:
    """Numbers the steps of one run.

    Parameters
    ----------
    steps : int
        Total number of steps.
    """

    def __init__(self, steps: int) -> None:
        self._steps = steps
        self._i = 0
        self._start = time.monotonic()

    def header(self, title: str, about: str = "") -> None:
        """Print what is about to run."""
        line = Text(clean(title), style="bold")
        if about:
            line = Text.assemble(line, _join(f" {DOT} {about}"))
        console.print(line, soft_wrap=True)
        console.print()

    def _number(self) -> str:
        self._i += 1
        return f"{self._i:>{len(str(self._steps))}}/{self._steps}"

    @contextmanager
    def step(self, text: str) -> Iterator[Step]:
        """Run one step. It resolves to done, or to failed if it raises."""
        global _current
        step = _current = Step(self._number(), text)
        try:
            step._spin()
            yield step
        except KeyboardInterrupt:
            step.warn("interrupted")
            raise _LoggedInterrupt from None
        except BaseException:
            step._resolve(FAIL, "red", word="failed")
            raise
        else:
            step.done()
        finally:
            _current = None

    def planned(self, text: str) -> None:
        """Log a step that a dry run leaves out."""
        event(DRY, "dim", Text(self._number(), style="dim"), " ", text)

    def finish(self, title: str, *lines: Part) -> None:
        """Print the closing summary, with the total time."""
        took = _took(time.monotonic() - self._start)
        head = Text.assemble(
            (clean(title), "bold green"), (f" {DOT} {took}" if took else "", "dim")
        )
        panel("green", head, *lines)


def run(main: Callable[[], None], as_json: bool = False) -> None:
    """Run `main` and exit with 0, 1 on failure or 130 on Ctrl-C.

    Parameters
    ----------
    main : Callable[[], None]
        The tool. It prints its own result to stdout.
    as_json : bool, optional
        Print ``{"error": "..."}`` to stdout on failure. Pass the tool's
        ``--json`` flag.
    """

    def report(message: str) -> None:
        if as_json:
            print(json.dumps({"error": message}))

    try:
        main()
    except KeyboardInterrupt as error:
        if not isinstance(error, _LoggedInterrupt):
            event(WARN, "yellow", "interrupted")
        if ANIMATE:
            console.show_cursor(True)
        report("interrupted")
        sys.exit(130)
    except CliError as error:
        lines: list[Part] = [str(error)]
        if error.hint:
            lines.append(_join(f"fix {DOT} ", Text(clean(error.hint), style="not dim")))
        panel("red", Text("failed", style="bold red"), *lines)
        report(str(error))
        sys.exit(1)
    except Exception as error:
        console.print()
        console.print_exception()
        report(f"{type(error).__name__}: {error}")
        sys.exit(1)
