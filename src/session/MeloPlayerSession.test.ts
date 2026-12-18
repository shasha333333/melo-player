import { describe, expect, it } from 'vitest'

import { MeloPlayerSession } from './MeloPlayerSession'

describe('MeloPlayerSession', () => {
  it('starts on the start screen', () => {
    const session = new MeloPlayerSession()

    expect(session.getSnapshot()).toEqual({ screen: 'start' })
  })
})
