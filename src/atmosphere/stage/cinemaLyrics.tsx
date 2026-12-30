import { smooth } from '../painting'
import type { VerseProps } from '../studio'
import { verseTiming } from '../verseTiming'

const defaults = {
  fadeIn: 0.26,
  fadeOut: 0.21,
}

export function InlineVerse(props: VerseProps & { children?: React.ReactNode }) {
  const { age, length, remaining } = verseTiming(props)
  const text = props.display.activeText
  if (!text?.trim()) return null
  const edge = Math.min(0.17 * length, defaults.fadeIn)
  const exit = Math.min(0.143 * length, defaults.fadeOut)
  const finalCaption = props.seconds + remaining >= props.duration - 0.001
  const minimum = 1 - 0.17 * (props.entranceAmount ?? 0.72) / 0.72
  const opacity = props.reducedMotion || !length
    ? 1
    : minimum + (1 - minimum) * smooth(0, edge, age) * (finalCaption ? 1 : smooth(0, exit, remaining))
  return <span className="verse-fade" style={{ opacity }}>{props.children ?? text}</span>
}
