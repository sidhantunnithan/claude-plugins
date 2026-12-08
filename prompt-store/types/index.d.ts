export type Scope = 'user' | 'local'

export type Mode = { kind: 'list' } | { kind: 'rename'; name: string }

export type Trashed = { scope: Scope; name: string; uri: string }

declare module 'claude-code' {
  interface PluginState {
    'prompt-store': {
      scope: Scope
      mode: Mode
      filter: string
      expanded: string | null
      focused: string | null
      trashed: Trashed | null
      notice: string | null
      highlighted: string | null
      inFilter: boolean
    }
  }
}
