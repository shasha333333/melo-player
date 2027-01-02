import { createContext, useContext, useSyncExternalStore } from 'react'
import type { AlignmentControls } from '../lyrics/alignment/contracts'

export const AlignmentContext = createContext<AlignmentControls | null>(null)
const empty = () => undefined
const noop = () => () => {}
export function useAlignment() {
  const actions = useContext(AlignmentContext)
  const state = useSyncExternalStore(actions?.subscribe ?? noop, actions?.snapshot ?? empty)
  return { actions, state }
}
