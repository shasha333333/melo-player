export const MODE_GROUPS = [
  { label: '海报', entries: [{ id: 'original', name: '原版', hint: '原版海报和未经处理的原声' }] },
  {
    label: 'I · 古典绘画与印刷',
    entries: [
      { id: 'oil', name: '油画厚涂呼吸', hint: '低频推动厚涂笔触，刀脊在侧光中明灭' },
      { id: 'ink', name: '水墨宣纸晕染', hint: '宣纸上湿墨扩散，干笔留下飞白' },
      { id: 'swiss', name: '瑞士国际主义海报', hint: '歌名首尾字裁切，十二栏网格标记歌曲进度' },
      { id: 'screen', name: '丝网套印分色', hint: '两色网版叠印封面，边缘留有墨孔和微裂纹' },
      { id: 'etching', name: '铜版雕刻与蚀刻', hint: '声压改变交叉排线的密度，椭圆刻纹围住画面' },
      { id: 'halftone', name: '半调网点暗房', hint: '封面明暗化作网点，亮部保留纸白' },
    ],
  },
  {
    label: 'II · 光学镜头与暗房',
    entries: [
      { id: 'tilt', name: '移轴微缩景深', hint: '微缩电车穿过清晰焦面，近景和远景柔化' },
      { id: 'film', name: '胶片漏光与片基', hint: '片孔、划痕和片头残影，暖色漏光缓慢移动' },
      { id: 'aberration', name: '棱镜色差折射', hint: '沿棱镜分开三色，深暗部保持干净' },
      { id: 'glass', name: '液态透镜焦散', hint: '焦散亮纹在两翼流动，封面中央轻微折射' },
      { id: 'safelight', name: '暗房显影呼吸', hint: '琥珀显影盘里，潜像随持续响度渐显' },
    ],
  },
  {
    label: 'III · 流体与自然介质',
    entries: [
      { id: 'smoke', name: '卷曲烟雾', hint: '烟丝沿多尺度旋涡卷曲上升' },
      { id: 'aurora', name: '极光丝绒幕布', hint: '光幕垂落，低频推动两侧弥散的柔光' },
      { id: 'ferro', name: '磁流体尖峰', hint: '磁刺依低频收放，液面映出细长高光' },
      { id: 'drop', name: '墨滴入水扩散', hint: '慢沉的墨云沿末梢分叉凝珠' },
      { id: 'haze', name: '热浪空气折射', hint: '地平线与封面边缘轻轻折射热气' },
    ],
  },
  {
    label: 'IV · 几何与拓扑空间',
    entries: [
      { id: 'prism', name: '万花筒镜面折叠', hint: '十六折镜像围绕缓慢移动的中心拼接' },
      { id: 'terrain', name: '拓扑等高线地形', hint: '双色等高线随高度场起伏' },
      { id: 'mobius', name: '莫比乌斯环', hint: '单侧缎带转过半圈，扭转线框随光显形' },
      { id: 'dust', name: '引力微尘星云', hint: '微粒围绕多个引力源缓行，前景轻微散焦' },
      { id: 'tunnel', name: '无尽纵深隧道', hint: '拱门随节拍推进，远景逐层隐入薄雾' },
    ],
  },
  {
    label: 'V · 声学仪器与矢量',
    entries: [
      { id: 'knot', name: 'X-Y 李萨如结绳', hint: '双声道相位驱动闭合曲线，长尾留下磷光' },
      { id: 'crt', name: 'CRT 示波器', hint: '正向过零触发波形，扫描线模拟荧光屏' },
      { id: 'vu', name: '双针 VU 装置', hint: '左右声道电平推动带阻尼和过冲的双针' },
      { id: 'vector', name: '激光向量雕塑', hint: '光束依线长逐段扫描立体骨架' },
    ],
  },
  {
    label: 'VI · 歌词与听感',
    backgroundLabel: 'VI · 舞台与场景',
    entries: [
      { id: 'spring', name: '弹簧景深歌词', hint: '主句弹性合焦，邻句向两侧虚化' },
      { id: 'orbit', name: '径向环绕歌词', hint: '上句与当前句沿封面两侧弧线排布' },
      { id: 'cinema', name: '电影宽银幕字幕', hint: '宽银幕遮幅和随时间轴淡入淡出的字幕' },
      { id: 'bloom', name: '逐字柔光', hint: '逐词时间优先，普通歌词按标点和字长推进' },
      { id: 'vinyl', name: '黑胶底噪', hint: '轻微唱片底噪与细小爆豆声，唱臂随进度内移' },
      { id: 'tape', name: '磁带暖色', hint: '卷盘转动，柔化高频并加入轻微磁带饱和' },
      { id: 'room', name: '房间混响', hint: '立体声早期反射与渐暗的混响尾音' },
      { id: 'midnight', name: '午夜降噪', hint: '柔化峰值和齿音，轻压安静段的微弱声响' },
    ],
  },
] as const

type Entry = (typeof MODE_GROUPS)[number]['entries'][number]
export type Mode = Entry['id']
export type Scene = Exclude<Mode, 'original'>
export const MODES: readonly Entry[] = MODE_GROUPS.flatMap<Entry>((group) => group.entries)


export const LYRIC_STYLES = {
  original: '原版歌词',
  spring: '弹簧景深',
  orbit: '径向环绕',
  cinema: '电影字幕',
  bloom: '逐字柔光',
} as const
export const SOUNDS = {
  original: '原声',
  vinyl: '黑胶底噪',
  tape: '磁带暖色',
  room: '房间混响',
  midnight: '午夜降噪',
} as const

export type LyricStyle = keyof typeof LYRIC_STYLES
export type Sound = keyof typeof SOUNDS

// A background choice describes only what will be drawn.
const sceneNames: Partial<Record<Mode, string>> = {
  glass: '水面焦散',
  haze: '热浪地平线',
  film: '胶片片基',
  cinema: '电影光晕',
  original: '原版背景',
  spring: '景深光斑',
  orbit: '环形轨道',
  bloom: '柔光灯带',
  vinyl: '黑胶唱片',
  tape: '磁带卷盘',
  room: '房间灯带',
  midnight: '午夜月晕',
}

export function backgroundName(id: Mode) {
  return sceneNames[id] ?? MODES.find((entry) => entry.id === id)!.name
}

export const COATINGS = {
  original: '原图',
  glass: '液态透镜',
  haze: '热浪折射',
} as const

export const VISUALIZERS = {
  original: '关闭',
  wave: '底部实时波形',
  vu: '两侧双针 VU',
} as const

export const FINISHES = {
  leak: '胶片漏光',
  matte: '宽银幕遮幅',
  grain: '静态细颗粒',
  vignette: '画面暗角',
  coverDepth: '封面立体阴影',
} as const

export type Coating = keyof typeof COATINGS
export type Visualizer = keyof typeof VISUALIZERS
export type Finish = keyof typeof FINISHES
