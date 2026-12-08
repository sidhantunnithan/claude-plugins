import { expect, test } from 'claude-code/testing'

// The test kit's stand-ins do not hear the `$` calls a Button's press makes
// (`ui.focus`, `ui.close`), so the menu and its actions are checked live, in tmux.

const HOME = '/home/me'
const CWD = '/work'
const PANE = { plugin: 'prompt-store', component: 'Pane', requestId: 'prompt-store', props: {} as never } as const

// Hooks beneath the plugin: a filesystem of prompt files and realpath over it.
const engine = (on: any, files: Record<string, string>) => {
  const abs = (path: string) => (path.startsWith('/') ? path : `${CWD}/${path}`)
  const value = (v: unknown) => ({ value: v }) as never
  const under = (dir: string) => Object.keys(files).filter(path => path.startsWith(abs(dir) + '/'))

  on('env.get', () => value(HOME))
  on('fs.exists', (_: any, e: any) => value(under(e.path).length > 0))
  on('fs.list', (_: any, e: any) =>
    value(under(e.path).map(path => ({ name: path.slice(abs(e.path).length + 1), kind: 'file', size: 0, mtimeMs: 0 }))))
}

const rows = async (ui: any) =>
  ((await ui.findAll({ type: 'Button' })) as { key: string; text: string }[])
    .filter(button => button.key.startsWith('row:'))
    .map(button => button.text.replace(/^\s*❯?\s*/, ''))

// The row drawn highlighted, which Enter in the filter inserts.
const lit = async (ui: any) =>
  ((await ui.findAll({ type: 'Button' })) as { key: string; text: string }[])
    .find(button => button.key.startsWith('row:') && button.text.trimStart().startsWith('❯'))
    ?.key.slice(4)

test('lists the user scope, sorted, on every surface', async ($, on) => {
  engine(on, {
    [`${HOME}/.claude/prompts/zeta.md`]: 'z',
    [`${HOME}/.claude/prompts/alpha.md`]: 'a',
    [`${CWD}/.claude/prompts/local-one.md`]: 'l',
  })
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect(await rows(ui)).toEqual(['alpha', 'zeta'])
    await ui.unmount()
  }
})

test('highlights the top match, and the top match again as the filter changes', async ($, on) => {
  engine(on, {
    [`${HOME}/.claude/prompts/alpha.md`]: 'a',
    [`${HOME}/.claude/prompts/beta.md`]: 'b',
    [`${HOME}/.claude/prompts/gamma.md`]: 'g',
  })
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect(await lit(ui)).toBe('alpha')
    await ui.input({ key: 'filter', text: 'ga', kind: 'change' })
    expect(await rows(ui)).toEqual(['gamma'])
    expect(await lit(ui)).toBe('gamma')
    await ui.input({ key: 'filter', text: 'a', kind: 'change' })
    expect(await lit(ui)).toBe('alpha')
    await ui.unmount()
  }
})
