# 08 · 讨论如何导出带氛围的 4∶3 静帧

Status: ready-for-agent
Resolution: implemented

目前[封面导出](../../../src/views/useCoverExport.ts)固定内容与版式，输出 1440 × 1080 PNG。实时舞台是 16∶9，直接居中裁切会丢掉双针表、唱盘和拱门两翼。

建议保留现有手动导出和录制配套封面的默认行为。若增加独立静帧能力，优先比较重新构图与保留完整舞台两种方案。以[双针 VU](../../../src/atmosphere/instruments/vu.ts)和[径向歌词](../../../src/atmosphere/stage/orbit.tsx)为例，明确双侧主体与文字如何避让。

**待决定**　是否包含歌词和时间码？有余辉或粒子历史的模式应保留屏幕当下的状态，还是按当前时间重新绘制？是否需要单独的导出入口？

## Comments

2026-12-30　尚未确定产品范围，本票不改变 [PNG 绘制](../../../src/export/coverCard.ts)或 OBS 录制。

2026-12-30　已通过 [4∶3 封面](../../melo-player-cover/spec.md) 实现。共用封面导出入口，定格背景和可视化层的实际像素，在上下留白区单独排版歌词及可选时间。
