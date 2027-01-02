import { AlignmentController } from '../../lyrics/alignment/AlignmentController'
import { LocalAlignmentEngine } from './LocalAlignmentEngine'
import { identify, decode } from './audio'
import { storage } from './storage'

const key = 'melo.alignment.enabled'
export function createBrowserAlignment() {
  let enabled = false
  try { enabled = localStorage.getItem(key) === '1' } catch { /* Session only. */ }
  return new AlignmentController({
    engine: new LocalAlignmentEngine(), identify, decode, storage,
    preference(on) {
      try { localStorage.setItem(key, on ? '1' : '0') } catch { /* Session only. */ }
    },
  }, enabled)
}
