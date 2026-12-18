import type { ReducedMotionPreference } from '../session/ports'

export class ReducedMotionMediaQuery implements ReducedMotionPreference {
  private readonly query: MediaQueryList

  constructor(query: MediaQueryList = window.matchMedia('(prefers-reduced-motion: reduce)')) {
    this.query = query
  }

  prefersReducedMotion(): boolean {
    return this.query.matches
  }

  subscribe(listener: () => void): () => void {
    this.query.addEventListener('change', listener)
    return () => {
      this.query.removeEventListener('change', listener)
    }
  }
}
