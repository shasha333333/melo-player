# Melo 氛围模式规格矩阵

下表列出六卷 33 套官方搭配。原版单独保留。每套都有独立背景，卷 VI 还包含可单独选择的歌词样式或听感。单独选背景不会带上其他效果。液态透镜与热浪搭配会同时应用同名封面折射，胶片和电影搭配分别带有漏光和遮幅。详见[操作说明](atmosphere.md)。

| 卷 | 模式 | 独立模块 | 表现 | 驱动 | 降级 |
| --- | --- | --- | --- | --- | --- |
| I | 油画厚涂呼吸 | [oil](../src/atmosphere/print/oil.ts) | 沿封面轮廓落笔、亚麻布与刀脊投影 | 封面梯度、低频、声压 | 稀疏毛刷与织纹 |
| I | 水墨宣纸晕染 | [ink](../src/atmosphere/print/ink.ts) | 宣纸纤维、毛细沉积与干笔飞白 | 声压、低频 | 定形墨池与渐淡洇圈 |
| I | 瑞士国际主义海报 | [swiss](../src/atmosphere/print/swiss.ts) | 十二栏进度尺、裁切大字与套印色标 | 歌名、进度 | 几何铅字与留白 |
| I | 丝网套印分色 | [screen](../src/atmosphere/print/screen.ts) | 双色斜网、墨孔、边缘积墨与干燥裂纹 | 封面像素、中频 | 分色几何底版 |
| I | 铜版雕刻与蚀刻 | [etching](../src/atmosphere/print/etching.ts) | 交叉排线、机刻花纹与压版框 | 振幅、节拍 | 单向钢针排线 |
| I | 半调网点暗房 | [halftone](../src/atmosphere/print/halftone.ts) | 独立偏移网版、变径网点与纯黑暗阶 | 封面明度、高频 | Canvas 双版粗网点 |
| II | 移轴微缩景深 | [tilt](../src/atmosphere/optics/tilt.ts) | 弧形接触网与电车、沿焦面距离渐变的景深 | 进度、低频 | 三段清晰度平面 |
| II | 胶片漏光与片基 | [film](../src/atmosphere/optics/film.ts) | 片门、品红漏光、划痕与倒计时残片 | 时间、进度 | 暖色片基与静态划痕 |
| II | 棱镜色差折射 | [aberration](../src/atmosphere/optics/aberration.ts) | RGB 光谱偏移、焦散与黑位保护 | 封面、高频 | 封面像素三色分离或偏轴光谱弧 |
| II | 液态透镜焦散 | [glass](../src/atmosphere/optics/glass.ts) | 水面折射焦散、径向放大与平滑边缘 | 中高频、封面 | 同心焦散与低倍率放大 |
| II | 暗房显影呼吸 | [safelight](../src/atmosphere/optics/safelight.ts) | 红琥珀暗房、显影水纹与高光潜像 | 持续响度、封面 | 同心药液波纹与潜影 |
| III | 卷曲烟雾 | [smoke](../src/atmosphere/fields/smoke.ts) | 双尺度旋度、衰减涡与丝状轨迹 | 中频、气息 | 解析正弦流场 |
| III | 极光丝绒幕布 | [aurora](../src/atmosphere/fields/aurora.ts) | 低频弥散光、分层极光柱与垂向衰减 | 低频、进度 | 低密度渐变帘 |
| III | 磁流体尖峰 | [ferro](../src/atmosphere/fields/ferro.ts) | 磁刺生长、峰间遮光与灯箱镜面反射 | 低频、重音 | 二维径向液面及边缘高光 |
| III | 墨滴入水扩散 | [drop](../src/atmosphere/fields/drop.ts) | 缓沉菌伞、回卷触须与分叉小滴 | 频带、进度 | 简化伞冠与扩散纱幕 |
| III | 热浪空气折射 | [haze](../src/atmosphere/fields/haze.ts) | 局部折射、起伏地平线与封面边缘热气 | 中高频、封面 | 分段水平位移 |
| IV | 万花筒镜面折叠 | [prism](../src/atmosphere/geometry/prism.ts) | 镜像扇区、漂移锚与羽化接缝 | 封面、低频 | 封面镜像扇区或折叠几何 |
| IV | 拓扑等高线地形 | [terrain](../src/atmosphere/geometry/terrain.ts) | 等值线与坡面晕渲共用同一侵蚀高度场 | 低频、进度 | 低采样等值线 |
| IV | 莫比乌斯环 | [mobius](../src/atmosphere/geometry/mobius.ts) | 扭转曲面、双侧高光与半透明经纬线 | 声压、进度 | 低分段线框 |
| IV | 引力微尘星云 | [dust](../src/atmosphere/geometry/dust.ts) | 多引力源、数千微粒与近景散焦 | 节拍、低频 | 低密度解析轨道 |
| IV | 无尽纵深隧道 | [tunnel](../src/atmosphere/geometry/tunnel.ts) | 拱脚倒影、透视收束、雾化与节拍步进 | 节拍、进度 | 疏朗拱线与远雾 |
| V | X-Y 李萨如结绳 | [knot](../src/atmosphere/instruments/knot.ts) | 相位结绳与长尾磷光 | 左右声道相位、平衡 | 正弦双振子 |
| V | CRT 示波器 | [crt](../src/atmosphere/instruments/crt.ts) | 亚采样过零触发、束流驻留与荧光余辉 | 时域样本、响度 | 确定性复合波形 |
| V | 双针 VU 装置 | [vu](../src/atmosphere/instruments/vu.ts) | 双表盘、机械阻尼、过冲与峰值保持 | 左右 RMS | 合成双通道摆幅 |
| V | 激光向量雕塑 | [vector](../src/atmosphere/instruments/vector.ts) | 按投影线长扫描，沿线段分配七层衰减余辉 | 频带、节拍 | 稀疏矢量轮廓 |
| VI | 弹簧景深歌词 | [背景](../src/atmosphere/stage/spring.tsx) · [歌词](../src/atmosphere/stage/springLyrics.tsx) | 邻句焦外、主句弹性回正与柔光 | 前后歌词、行时间 | 静态焦平面 |
| VI | 径向环绕歌词 | [背景](../src/atmosphere/stage/orbit.tsx) · [歌词](../src/atmosphere/stage/orbitLyrics.tsx) | 环形字带、切线刻度与逐行过渡 | 当前句、上句 | 无字轨道 |
| VI | 电影宽银幕字幕 | [背景](../src/atmosphere/stage/cinema.tsx) · [歌词](../src/atmosphere/stage/cinemaLyrics.tsx) | 上下遮幅、字幕底条与光圈进出 | 行级时间轴 | 静态宽银幕 |
| VI | 逐字柔光 | [背景](../src/atmosphere/stage/bloom.tsx) · [歌词](../src/atmosphere/stage/bloomLyrics.tsx) | 逐词起光、字素插值与词间停顿 | 增强 LRC、行时间 | 普通行估时或完整静态歌词 |
| VI | 黑胶底噪 | [背景](../src/atmosphere/stage/vinyl.ts) · [听感](../src/atmosphere/stage/vinylSound.ts) | 唱针沿唱纹内移、立体声表面噪声 | 播放态、进度 | 稀疏唱纹与原声 |
| VI | 磁带暖色 | [背景](../src/atmosphere/stage/tape.ts) · [听感](../src/atmosphere/stage/tapeSound.ts) | 卷径联动、外切带路、饱和与高频柔化 | 播放态、进度 | 静态卷盘与原声 |
| VI | 房间混响 | [背景](../src/atmosphere/stage/room.ts) · [听感](../src/atmosphere/stage/roomSound.ts) | 灯带跟随左右早期反射，混响尾音渐暗 | 播放态、响度 | 短反射与原声旁路 |
| VI | 午夜降噪 | [背景](../src/atmosphere/stage/midnight.ts) · [听感](../src/atmosphere/stage/midnightSound.ts) | 月晕、低频净化、嘶声和峰值柔化 | 播放态、音量包络 | 夜色静帧与原声 |

## 统一约定

- 默认从封面提取主色、辅色、高光与阴影，无封面时用灰蓝与陶土色。可单独指定画面配色和色温。文件名决定纹理种子。真实静音保留静音，分析不可用时才模拟节拍。
- 舞台使用逻辑坐标 1600 × 900，按实际舞台像素和设备像素比决定采样。文字区保留净空，边角压暗，静态细颗粒抑制色带。
- 使用原有媒体时间和歌词时间轴。暂停保留当前画面，定位、换曲、切模式都能重置有记忆的物理状态。减少动态时采用静态构图。
- 同时最多挂载一个背景、一个封面效果、一个附加可视化组件和一种听感。歌词排版、切行动画、逐字柔光和字幕底条可组合。多个光影层可叠加。切换、取消和卸载必须释放计算资源和音频支路。图形降级不得中断原声。
- 设置中可整套选择或分项调整。M、Shift+M 和 N 只切换背景，锁定背景时 N 保持原样。0 还原整套搭配。V 始终用于录制。
