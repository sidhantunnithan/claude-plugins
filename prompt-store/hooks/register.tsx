import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Mode, Scope, Trashed } from '../types'

const PANE = 'prompt-store'
const LIST: Mode = { kind: 'list' }
// Every key that types a character, as `ui.key` spells them.
const PRINTABLE = ['space', ...Array.from({ length: 94 }, (_, i) => String.fromCharCode(33 + i))]
const OPEN = {
  id: PANE, title: 'Prompts', focus: true, closeOnEscape: true, holdToasts: true, backgroundColor: 'transparent', rows: 16,
} as const

const scope = atom({ plugin: 'prompt-store', key: 'scope' } as const, 'user' as Scope)
const mode = atom({ plugin: 'prompt-store', key: 'mode' } as const, LIST)
const filter = atom({ plugin: 'prompt-store', key: 'filter' } as const, '')
// The prompt whose action menu is open under its row.
const expanded = atom({ plugin: 'prompt-store', key: 'expanded' } as const, null as string | null)
// The row last under the focus ring, which Esc returns to.
const focused = atom({ plugin: 'prompt-store', key: 'focused' } as const, null as string | null)
// The last deletion, which the Undo row restores.
const trashed = atom({ plugin: 'prompt-store', key: 'trashed' } as const, null as Trashed | null)
const notice = atom({ plugin: 'prompt-store', key: 'notice' } as const, null as string | null)
// The row Enter in the filter inserts; null, or a name filtered out, means the top match.
const highlighted = atom({ plugin: 'prompt-store', key: 'highlighted' } as const, null as string | null)
// Whether the filter holds the focus ring, so the arrow keys move the highlight.
const inFilter = atom({ plugin: 'prompt-store', key: 'inFilter' } as const, true)

// User prompts live under ~/.claude, local ones under the session's ./.claude.
async function dirOf($: EngineInterface, where: Scope) {
  if (where === 'local') return '.claude/prompts'
  return `${await $.env.get('HOME')}/.claude/prompts`
}

async function pathOf($: EngineInterface, where: Scope, name: string) {
  const { stdout } = await $.process.run(['realpath', '-m', `${await dirOf($, where)}/${name}.md`])
  return stdout.trim()
}

async function namesIn($: EngineInterface, where: Scope) {
  const dir = await dirOf($, where)
  if (!(await $.fs.exists(dir))) return []
  return (await $.fs.list(dir))
    .filter(entry => entry.kind === 'file' && entry.name.endsWith('.md'))
    .map(entry => entry.name.slice(0, -3))
    .sort((a, b) => a.localeCompare(b))
}

// fzf-style: the query's characters appear in the name in order, case ignored.
function matches(name: string, query: string) {
  const lower = name.toLowerCase()
  let at = 0
  for (const char of query.toLowerCase()) {
    at = lower.indexOf(char, at) + 1
    if (at === 0) return false
  }
  return true
}

// Why `name` cannot be a prompt's name in `where`, or undefined when it can.
async function refusal($: EngineInterface, where: Scope, name: string) {
  if (!name) return 'a name is needed'
  if (name.includes('/') || name.startsWith('.')) return 'a name has no "/" and does not start with "."'
  if ((await namesIn($, where)).includes(name)) return `"${name}" already exists`
  return undefined
}

// The highlighted row among the shown ones, the top one by default.
const pick = (shown: string[], name: string | null) =>
  name !== null && shown.includes(name) ? name : shown[0]

const say = ($: EngineInterface, text: string | null) => update($, notice, () => text)

// Moves the ring. The plugin's own ui.focus hook does not hear this move, so
// whether the filter holds the ring is kept here.
async function focusOn($: EngineInterface, key: string) {
  await update($, inFilter, () => key === 'filter')
  return $.ui.focus({ requestId: PANE, key })
}

async function focusRow($: EngineInterface, name: string | undefined) {
  await update($, focused, () => name ?? null)
  await focusOn($, name === undefined ? 'filter' : `row:${name}`)
}

async function back($: EngineInterface) {
  const name = (await read($, expanded)) ?? (await read($, focused)) ?? undefined
  await update($, mode, () => LIST)
  await update($, expanded, () => null)
  await say($, null)
  await focusRow($, name)
}

async function toggleScope($: EngineInterface) {
  await update($, scope, where => (where === 'user' ? 'local' : 'user'))
  await update($, expanded, () => null)
  await say($, null)
}

// The editor runs in a tmux popup: a mod cannot hand the terminal itself to a program.
// The keys go back to the prompt box while it runs, so the pane takes them again
// after, with the ring back on `returnTo`.
async function openEditor($: EngineInterface, editor: string, path: string, returnTo: string) {
  const pane = await $.env.get('TMUX_PANE')
  if (!pane) {
    $.ui.toast(`prompt-store: editing needs tmux. The file is ${path}`)
    return
  }
  const quoted = `'${path.replaceAll("'", `'\\''`)}'`
  const popup = $.process.spawn({
    argv: ['tmux', 'display-popup', '-E', '-t', pane, '-w', '80%', '-h', '80%', `${editor} ${quoted}`],
  })
  for await (const _ of popup);
  $.ui.invalidate('ui.render')
  await $.ui.open(OPEN)
  await focusOn($, returnTo)
}

async function insert($: EngineInterface, name: string) {
  const text = (await $.fs.read(await pathOf($, await read($, scope), name))).trimEnd()
  await $.ui.close({ id: PANE })
  const filled = await $.prompt.fill({ text, mode: 'insert' })
  if (!filled.isFilled) $.ui.toast(`prompt-store: could not insert "${name}" (${filled.refusal ?? 'refused'})`)
}

async function add($: EngineInterface, editor: string, name: string) {
  const where = await read($, scope)
  const why = await refusal($, where, name)
  if (why) return say($, why)
  const path = await pathOf($, where, name)
  await $.process.run(['mkdir', '-p', await dirOf($, where)])
  await $.fs.write(path, '')
  await update($, filter, () => '')
  await update($, highlighted, () => name)
  await say($, null)
  await focusOn($, 'filter')
  void openEditor($, editor, path, 'filter')
}

async function rename($: EngineInterface, from: string, to: string) {
  const where = await read($, scope)
  if (to === from) return back($)
  const why = await refusal($, where, to)
  if (why) return say($, why)
  await $.process.run(['mv', '-n', await pathOf($, where, from), await pathOf($, where, to)])
  await update($, expanded, () => to)
  await back($)
}

const trashList = async ($: EngineInterface) =>
  (await $.process.run(['gio', 'trash', '--list'])).stdout.split('\n').filter(Boolean)

async function remove($: EngineInterface, name: string) {
  const where = await read($, scope)
  const before = new Set(await trashList($))
  const done = await $.process.run(['gio', 'trash', await pathOf($, where, name)])
  if (done.exitCode !== 0) return say($, `could not delete "${name}": ${done.stderr.trim()}`)
  // The new entry's trash:/// URI, which `gio trash --restore` takes back.
  const uri = (await trashList($)).find(line => !before.has(line))?.split('\t')[0]
  await update($, trashed, () => (uri ? { scope: where, name, uri } : null))
  await update($, expanded, () => null)
  await say($, uri ? null : `deleted "${name}"`)
  await focusOn($, uri ? 'undo' : 'filter')
}

async function restore($: EngineInterface) {
  const last = await read($, trashed)
  if (!last) return
  const done = await $.process.run(['gio', 'trash', '--restore', last.uri])
  if (done.exitCode !== 0) return say($, `could not restore "${last.name}": ${done.stderr.trim()}`)
  await update($, trashed, () => null)
  await update($, scope, () => last.scope)
  await focusRow($, last.name)
}

export const register: Register = (on, options) => {
  const editor = String(options.editor ?? 'vi')
  // The rows the pane last drew, which the arrow keys step through.
  let shownNow: string[] = []

  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'prompt-store',
      description: 'Pick a saved prompt to insert; add, edit, rename or delete prompts',
    })
    return next(e)
  })

  on('command.run', { command: 'prompt-store' }, async $ => {
    await update($, scope, () => 'user')
    await update($, mode, () => LIST)
    await update($, filter, () => '')
    await update($, expanded, () => null)
    await update($, focused, () => null)
    await update($, trashed, () => null)
    await update($, highlighted, () => null)
    await update($, inFilter, () => true)
    await say($, null)
    await $.ui.open(OPEN)
    return {}
  })

  // Esc goes back a step (out of a rename, or closes an open action menu) before
  // it closes the pane.
  on('ui.close', async ($, e, next) => {
    const isDeep = (await read($, mode)).kind !== 'list' || (await read($, expanded)) !== null
    if (e.id !== PANE || e.origin.kind !== 'person' || !isDeep) return next(e)
    // Escape handed the keys back to the prompt box; take them again.
    await $.ui.open(OPEN)
    await back($)
    return { value: undefined }
  })

  // Remember the row under the ring; moving off a row and its menu folds the menu.
  on('ui.focus', { requestId: PANE }, async ($, e, next) => {
    const element = e.element ?? ''
    const open = await read($, expanded)
    if (element.startsWith('row:')) await update($, focused, () => element.slice(4))
    await update($, inFilter, () => element === 'filter')
    if (open !== null && !element.startsWith('act:') && element !== `row:${open}`) {
      await update($, expanded, () => null)
    }
    return next(e)
  })

  // Up and Down in the filter move the highlight instead of the focus ring, wrapping at the ends.
  on('ui.key', { component: 'Pane', requestId: PANE, key: ['up', 'down'] }, async ($, e, next) => {
    if (!(await read($, inFilter)) || shownNow.length === 0) return next(e)
    const at = shownNow.indexOf(pick(shownNow, await read($, highlighted))!)
    const to = (at + (e.key === 'up' ? -1 : 1) + shownNow.length) % shownNow.length
    await update($, highlighted, () => shownNow[to])
    return {}
  })

  // A character typed while a row or button holds the ring goes into the filter;
  // otherwise the pane has no use for it and the engine hands it to the prompt box.
  on('ui.key', { component: 'Pane', requestId: PANE, key: PRINTABLE }, async ($, e, next) => {
    if (e.ctrl || e.meta || (await read($, inFilter)) || (await read($, mode)).kind === 'rename') return next(e)
    await update($, filter, query => query + (e.key === 'space' ? ' ' : e.key))
    await update($, highlighted, () => null)
    await focusOn($, 'filter')
    return {}
  })

  // Tab in the filter switches between the user and local prompts.
  on('ui.key', { component: 'Pane', requestId: PANE, key: 'tab' }, async ($, e, next) => {
    if (e.shift || !(await read($, inFilter))) return next(e)
    await toggleScope($)
    return {}
  })

  // In the filter, Ctrl+X then E opens the highlighted prompt in the editor, N
  // renames it, D deletes it. U, anywhere in the pane, restores the last deletion. Ctrl+X starts the engine's own chords, so an unbound
  // one arrives whole as one key.
  on('ui.key', { component: 'Pane', requestId: PANE, key: ['ctrl+x e', 'ctrl+x n', 'ctrl+x d', 'ctrl+x u'] }, async ($, e, next) => {
    if (e.key === 'ctrl+x u') {
      if (!(await read($, trashed))) return next(e)
      void restore($)
      return {}
    }
    const name = pick(shownNow, await read($, highlighted))
    if (!(await read($, inFilter)) || name === undefined) return next(e)
    if (e.key === 'ctrl+x n') {
      await update($, mode, () => ({ kind: 'rename', name }) as Mode)
      void focusOn($, `rename:${name}`)
      return {}
    }
    if (e.key === 'ctrl+x d') {
      void remove($, name)
      return {}
    }
    const where = await read($, scope)
    void pathOf($, where, name).then(path => openEditor($, editor, path, 'filter'))
    return {}
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text, Button, Input } = $.ui.resolve(e)
    const where = await read($, scope)
    const now = await read($, mode)
    const query = await read($, filter)
    const open = await read($, expanded)
    const message = await read($, notice)
    const typing = await read($, inFilter)
    const gone = await read($, trashed)
    const names = await namesIn($, where)
    const shown = names.filter(name => matches(name, query))
    const canCreate = query.trim() !== '' && !names.includes(query.trim())
    shownNow = shown
    const lit = typing ? pick(shown, await read($, highlighted)) : undefined

    const tab = (one: Scope, label: string) =>
      one === where ? <Text bold color="claude">{label}</Text> : <Text dimColor>{label}</Text>

    const action = (key: string, label: string, act: () => unknown) => (
      <Button key={`act:${key}`} plain onPress={act}>{label}</Button>
    )

    return (
      <Box flexDirection="column">
        <Button key="scope" plain onPress={() => toggleScope($)}>
          {tab('user', 'User')} <Text dimColor>│</Text> {tab('local', 'Local')}
        </Button>
        {gone && (
          <Button key="undo" plain onPress={() => restore($)}>
            <Text dimColor>{`deleted "${gone.name}" · `}</Text>Undo
          </Button>
        )}
        <Text> </Text>
        <Input key="filter" placeholder="filter prompts" value={query} autoFocus
          onInput={async (value: string) => {
            await update($, filter, () => value)
            await update($, highlighted, () => null)
          }}
          onSubmit={async (value: string) => {
            const chosen = pick(names.filter(name => matches(name, value)), await read($, highlighted))
            if (chosen !== undefined) return insert($, chosen)
            if (value.trim()) return add($, editor, value.trim())
          }} />
        {names.length === 0 && !canCreate && <Text dimColor>No prompts here. Type a name to create one.</Text>}
        {shown.map(name =>
          now.kind === 'rename' && now.name === name ? (
            <Input key={`rename:${name}`} value={name} autoFocus submitLabel="rename"
              onSubmit={(value: string) => rename($, name, value.trim())} />
          ) : (
            <Box key={`item:${name}`} flexDirection="column">
              <Button key={`row:${name}`} plain onPress={async () => {
                await update($, expanded, () => name)
                await focusOn($, 'act:insert')
              }}>
                {open === name ? `▸ ${name}` : lit === name ? <Text bold color="claude">{`❯ ${name}`}</Text> : `  ${name}`}
              </Button>
              {open === name && (
                <Box flexDirection="row" columnGap={3} paddingLeft={4}>
                  {action('insert', 'Insert', () => insert($, name))}
                  {action('edit', 'Edit', async () => openEditor($, editor, await pathOf($, where, name), 'act:edit'))}
                  {action('rename', 'Rename', async () => {
                    await update($, mode, () => ({ kind: 'rename', name }) as Mode)
                    await focusOn($, `rename:${name}`)
                  })}
                  {action('delete', 'Delete', () => remove($, name))}
                </Box>
              )}
            </Box>
          ),
        )}
        {canCreate && (
          <Button key="create" plain onPress={() => add($, editor, query.trim())}>
            <Text color="suggestion">+ Create</Text> {`"${query.trim()}"`}
          </Button>
        )}
        <Text> </Text>
        {message && <Text color="warning">{message}</Text>}
        <Text dimColor>
          {now.kind === 'rename' ? 'enter save · esc back' : `↑↓ move · enter ${typing ? `insert · ^x e edit · ^x n rename · ^x d delete${gone ? ' · ^x u undo' : ''} · tab user/local` : open ? 'run' : 'open'} · esc ${open ? 'back' : 'close'}`}
        </Text>
      </Box>
    )
  })
}
