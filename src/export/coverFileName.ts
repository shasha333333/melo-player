/** 取 OBS 返回路径的文件名，扩展名换成 .png。 */
export function coverFileNameFor(outputPath: string): string {
  const name = outputPath.split(/[\\/]/).pop() ?? ''
  const base = name.replace(/\.[^.]*$/, '')
  return `${base === '' ? 'cover' : base}.png`
}
