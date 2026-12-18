export type SessionScreen = 'start'

export interface MeloPlayerSessionState {
  readonly screen: SessionScreen
}

/**
 * The headless application session for Melo Player.
 *
 * It owns user-visible state and accepts user intents; React views only read
 * snapshots. Browser capabilities will be attached behind explicit ports.
 */
export class MeloPlayerSession {
  private readonly state: MeloPlayerSessionState = { screen: 'start' }

  getSnapshot(): MeloPlayerSessionState {
    return this.state
  }
}
