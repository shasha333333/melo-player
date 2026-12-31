# Melo Player · 观赏模式与听感

2026-12-30 已完成六卷 33 个独立模式、直链封面本机保存与设置折叠的代码接入。原版海报和既有播放操作保留。各模式的视觉、声音与降级路径见[规格矩阵](../../docs/atmosphere-matrix.md)。

本轮提交与交付边界见[开发进度](../../docs/progress.md)。下列编号用于引用，不代表依赖顺序。

## 后续票据

| 票据 | 关注点 | 状态 |
| --- | --- | --- |
| [01 · 会话装载重构](issues/01-session-loading.md) | 统一提交新曲，保留播放意图与录制规则 | 已实现 |
| [02 · 渲染资源回收](issues/02-scene-resource-lifetime.md) | 初始化中途失败也能撤销已分配资源 | 已实现 |
| [03 · 连续切换过渡](issues/03-interrupted-dissolve.md) | 淡化中再次切换时从可见帧衔接 | 1.1 候选 |
| [04 · 音效支路回收](issues/04-audio-tail-budget.md) | 连续定位后控制噪声与卷积节点数量 | 已实现 |
| [05 · 折叠摘要](issues/05-settings-draft-summary.md) | 标明未应用歌词与正在编辑的预设名 | 1.1 候选 |
| [06 · 逐字光带](issues/06-lyric-light-timing.md) | 让背景光带与词间停顿同步 | 1.1 候选 |
| [07 · 封面副本管理](issues/07-cover-archive.md) | 确定占用摘要、清理与迁移边界 | 后续讨论 |
| [08 · 氛围静帧导出](issues/08-atmosphere-still.md) | [歌词剧照](../melo-player-cover/spec.md) 保留完整宽屏画布 | 已实现 |

2026-12-31 更新。01、02、04、08 已实现。RC1 冻结后，03、05、06 归入 1.1 候选，07 后续讨论。
