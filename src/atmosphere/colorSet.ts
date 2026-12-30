import { blend, type Palette } from './painting'
import type { Preferences } from './preferences'

const fixed = {
  celadon: ['#397b73', '#ba8256', '#102e2d', '#e1f3e9'],
  amber: ['#b96c34', '#974452', '#351e1c', '#fff0cf'],
  indigo: ['#5264a8', '#95749f', '#181e39', '#e6edff'],
} as const

/** Preserve the theme's polarity and the song seed, even with a fixed color set. */
export function colorSet(mapped: Palette, colors: Preferences['colors'], temperature: Preferences['temperature']): Palette {
  if (colors === 'original' && temperature === 'original') return mapped
  const [main, accent, shade, light] = colors === 'original'
    ? [mapped.main, mapped.accent, mapped.shade, mapped.light] : fixed[colors]
  const tone = temperature === 'cool' ? '#78bce9' : '#ffaf58'
  const tint = (color: string, weight: number) =>
    temperature === 'original' ? color : blend(color, tone, weight)
  const darkBase = tint(blend(shade, '#11121a', 0.32), 0.065)
  const paper = tint(blend(light, '#fffdf8', 0.38), 0.095)
  return {
    ...mapped,
    main: tint(main, 0.28), accent: tint(accent, 0.23),
    light: paper, shade: darkBase,
    ground: mapped.dark ? darkBase : paper,
    ink: mapped.dark ? paper : darkBase,
  }
}
