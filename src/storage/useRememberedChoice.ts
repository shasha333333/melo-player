import { useState } from 'react'

// UI choices are independent of the applied mix and the configuration draft.
// Store stable keys, never list positions or transient previews.
export function useRememberedChoice<T extends string | boolean>(
  name: string, choices: readonly T[], fallback: T,
) {
  const key = 'melo.ui.v1.' + name
  const [value, setValue] = useState<T>(() => {
    try {
      const stored: unknown = JSON.parse(localStorage.getItem(key) ?? 'null')
      return choices.find(choice => choice === stored) ?? fallback
    } catch {
      return fallback
    }
  })
  function choose(next: T) {
    setValue(next)
    try {
      localStorage.setItem(key, JSON.stringify(next))
    } catch {
      // Storage may be unavailable in private browsing. Keep the in-memory choice.
    }
  }
  return [choices.includes(value) ? value : fallback, choose] as const
}
