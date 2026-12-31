# 1.0 版本范围与历史票据

## RC1 冻结范围

- [Alpha](../melo-player-alpha/spec.md) 的基础播放、主题和编辑功能沿用原验收记录。10、13、14 维持原处置。
- [队列与进度](../melo-player-queue-progress/spec.md) 01–08 已实现。R 只切歌，空队列或单曲不重启播放。
- [视听搭配](../melo-player-mix/spec.md) 01–11、[封面](../melo-player-cover/spec.md) 01–04、[配置管理](../config-editor/spec.md) 01–04 已实现。
- [观赏模式](../melo-player-atmosphere/spec.md) 的 01、02、04、08 已实现。
- [早期屏幕录制](../melo-player-screen-recording/spec.md) 保留为历史方案。当前录制入口按 [ADR 0005](../../docs/adr/0005-obs-websocket-recording-backend.md) 验收。

## 转入后续版本

连续切换过渡、折叠摘要和逐字光带延至 1.1 候选，封面副本管理待讨论。保留原票据和依赖，见[原清单](../melo-player-atmosphere/spec.md#后续票据)。

## 验收与后续

RC1 已完成自动化回归、独立 OBS 合成音频实录和约 8 分钟连续播放。RC 期间优先修复回归。自动化与实机验收范围见[开发进度](../../docs/progress.md)。正式版前核对目标 OBS 场景的完整录制、音画同步、自动停止、封面和目录标记，以及连续播放的稳定性。正式版后的 1.0.x 用于缺陷修复。
