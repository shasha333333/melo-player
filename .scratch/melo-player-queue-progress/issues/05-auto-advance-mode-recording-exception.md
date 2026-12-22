# 05: 播完自动下一首、顺序模式接口与录制例外

**What to build:** 队列自然播完自动进入下一首的「顺序播放」模式，并预留未来 `shuffle` / `repeat-one` 的模式接口；录制进行中保持现有「录完停在最后一帧、显示重播、不循环」的行为。

**Blocked by:** 04: 授权音乐目录成为队列 + 手动切歌

**Status:** accepted

- [x] 非录制、顺序模式下自然播完：若队列有下一首 → 自动切到下一首并开始播放（复用 04 的加载、状态与快速切换规则）；若当前是最后一首 → 停在最后一帧、显示重播、不循环。
- [x] 自动切歌的下一首载入失败 → 停住并显示中文错误、不静默跳过；用户仍可手动 `↓` 或点击切歌。
- [x] 录制进行中抑制自动切歌：录制一首后面还有队列歌曲的歌时，播完仍停在最后一帧、显示重播，OBS 按现有流程在歌曲自然播完后停止；不切到下一首。
- [x] 录制结束回到普通界面后舞台保持 ended / 重播；之后若用户主动重播当前曲目（R / 空格 / 播放按钮）并再次播完，因录制已不在进行，恢复顺序模式的自动下一首。重播永远重播当前曲目。
- [x] 把播放模式建模为会话层状态 + 纯推进策略：预定义 `sequential | shuffle | repeat-one` 三个模式名，本期只有 `sequential` 接通并作为默认，另外两者不可达且不出现任何切换 UI；不引入随机或单曲循环的用户可见行为。
- [x] 更新 README 的当前能力与模块边界、补充 / 调整术语（如「播放队列」），并把本功能 spec 与本票范围对齐。
- [x] 验证按最小充分：会话层单测覆盖自动下一首、末尾停止、录制抑制、录制后重播恢复；优先扩展现有会话测试与 OBS fake backend 录制测试，不新增整套 e2e。

## Comments

- 2026-12-23 实现：`SongQueueState` 新增 `mode`（`SongQueuePlayMode = sequential | shuffle | repeat-one`，默认仅 `sequential` 可达），新增纯推进策略 `nextQueueIndexAfterEnd`（顺序模式返回下一项，末尾与预留模式返回 `null`）；会话在自然播完的三条路径（音频 `ended` 事件、时钟采样判结束、暂停时已结束）统一走 `settleNaturalEnd`，非录制且有下一首时自动选中下一首并自动播放，最后一首维持停在末尾；会话新增 `setRecordingActive(active)`，录制进入 / 退出经 `PosterStageView` 的录制回调通知 App 与会话，录制期间抑制自动下一首并保持 ended / 重播语义，退出后用户主动 `replay()` 再播完则恢复自动下一首；自动下一首载入失败保留旧歌停在末尾、显示中文错误、可手动重试。
- 文档：README 当前能力与模块边界、GLOSSARY 的播放队列 / 歌曲名 / 顺序播放、本功能 spec 的交付状态与进度条 / 抽屉当前视觉口径均已同步。
- 验证：`tsc --noEmit` 通过；`vitest run src/queue/songQueue.test.ts src/session/MeloPlayerSession.test.ts src/recording/obsRecordingFlow.test.ts` 3 个文件 140/140 通过，覆盖顺序推进策略、自动下一首（含 `ended` 事件与 `samplePlaybackClock` 两条结束路径）、末尾停止、自动切歌失败不跳过与手动重试、录制抑制与重播恢复，以及真实 `ObsRecordingFlow` + fake backend 的联动。未运行 ESLint / Prettier / 构建 / E2E，未截图或人工视觉巡检。
