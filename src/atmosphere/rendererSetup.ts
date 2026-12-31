import type { Renderer } from './studio'

interface Resource {
  dispose(): void
}

// Mode factories are synchronous. Share the current allocation list with their
// nested helpers only until a renderer takes ownership of the completed scene.
let pending: Resource[] | undefined

export function trackAllocation(resource: Resource) {
  pending?.push(resource)
}

export function initializeRenderer<T extends Renderer>(create: () => T | null): T | null {
  const parent = pending
  const resources: Resource[] = []
  pending = resources
  let renderer: T | null = null
  try {
    renderer = create()
    return renderer
  } finally {
    pending = parent
    if (!renderer) {
      for (const resource of resources.reverse()) {
        // Continue unwinding even if a lost drawing context rejects cleanup.
        try { resource.dispose() } catch { /* Preserve the original failure. */ }
      }
    }
  }
}
