export type Converter = (text: string) => string

// 仅作依赖缺失或加载失败时的最小去重兜底
const FALLBACK_T2S = new Map<string, string>([
  ['孫', '孙'],
  ['黃', '黄'],
  ['偉', '伟'],
  ['來', '来'],
  ['國', '国'],
  ['倫', '伦'],
  ['樂', '乐'],
  ['愛', '爱'],
  ['陳', '陈'],
  ['張', '张'],
  ['劉', '刘'],
  ['楊', '杨'],
  ['葉', '叶'],
  ['鍾', '钟'],
  ['龍', '龙'],
  ['雲', '云'],
  ['夢', '梦'],
  ['聲', '声'],
  ['聽', '听'],
  ['說', '说'],
  ['電', '电'],
  ['機', '机'],
  ['錄', '录'],
  ['現', '现'],
  ['場', '场'],
  ['專', '专'],
  ['輯', '辑'],
  ['臺', '台'],
  ['灣', '湾'],
  ['港', '港'],
  ['關', '关'],
  ['開', '开'],
  ['無', '无'],
  ['裡', '里'],
  ['後', '后'],
  ['為', '为'],
  ['們', '们'],
  ['這', '这'],
  ['個', '个'],
  ['會', '会'],
  ['對', '对'],
  ['時', '时'],
  ['過', '过'],
  ['還', '还'],
  ['點', '点'],
  ['發', '发'],
  ['見', '见'],
  ['實', '实'],
  ['經', '经'],
  ['問', '问'],
  ['題', '题'],
])

const converters: Partial<Record<'simplified' | 'traditional', Promise<Converter>>> = {}

function fallbackSimplified(text: string): string {
  let out = ''
  for (const ch of text) {
    out += FALLBACK_T2S.get(ch) ?? ch
  }
  return out
}


export function getToSimplified() {
  return getChineseConverter('simplified')
}

export function getChineseConverter(script: 'simplified' | 'traditional'): Promise<Converter> {
  return converters[script] ??= (async () => {
    try {
      const mod = (await import('opencc-js')) as {
        Converter?: (opts: { from: string; to: string }) => (text: string) => string
        default?: { Converter?: (opts: { from: string; to: string }) => (text: string) => string }
      }
      const createConverter = mod.Converter ?? mod.default?.Converter
      if (typeof createConverter === 'function') {
        const converter = createConverter(script === 'simplified' ? { from: 'hk', to: 'cn' } : { from: 'cn', to: 'tw' })
        return (text: string) => converter(text)
      }
      throw new Error('Converter export not found')
    } catch (err) {
      console.warn('[chineseText] opencc-js fallback:', err instanceof Error ? err.message : String(err))
      return script === 'simplified' ? fallbackSimplified : (value: string) => value
    }
  })()

}
