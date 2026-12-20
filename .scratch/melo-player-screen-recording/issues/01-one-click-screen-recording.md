# 01: 一键全屏纯净录制歌词海报为 MP4

**What to build:** 在海报舞台新增第三个悬浮按钮，一键完成共享画面捕获、全屏 + 纯净模式、歌曲从头播放与实时录制，自然播完后自动下载 4K60 MP4（H.264 + AAC）；支持取消与失败清理，并补齐文档和测试。

**Blocked by:** None

**Status:** accepted

- [x] 舞台右上角设置按钮与播放按钮下方出现第三个按钮，有中文可访问名称与提示；只在有歌曲的海报舞台存在，纯净模式中隐藏。
- [x] 点击后先做异步能力探测（getDisplayMedia / WebCodecs H.264+AAC 配置 / MediaStreamTrackProcessor / OPFS），不支持时中文失败提示并建议 OBS 或降低规格重试，不改变界面与播放状态。
- [x] 共享授权成功后才进入全屏与 `H` 纯净模式；取消/拒绝共享不进入全屏、不开始录制。捕获约束关闭光标，舞台在录制中 `cursor: none`。
- [x] 音频只来自当前歌曲播放器管线（保留本机监听与能量分析），不请求麦克风、不依赖共享音频；录制起点与 `currentTime = 0` 的从头播放对齐。
- [x] 输出目标 3840×2160 / 16:9 / 60fps、MP4 H.264 + AAC（WebCodecs 编码 + mp4-muxer 分片 fMP4 写入 OPFS，编码队列超过 8 帧即丢帧），不自动降级；整幅共享画面等比适配不裁切；编码器/写盘出错、共享被停止、播放失败立即中止、释放资源并显示中文失败提示，不下载半成品。
- [x] 录制期间屏蔽 `H`、`R`、`Space` 与按钮误触；`Esc` 退出全屏与 `fullscreenchange` 共用取消清理：停止录制、丢弃数据、释放流、退出纯净模式并恢复 UI。
- [x] 歌曲自然播完自动停止，文件下载名为 `Melo Player - <歌名> - <yyyyMMdd-HHmmss>.mp4`；非法字符/首尾点号空格清洗，空歌名回退；完成后退出全屏与纯净模式并显示结果。
- [x] 单元测试覆盖文件名规则与可注入的录制编排；Playwright 覆盖按钮、失败提示、锁定、取消清理，并在可自动化的环境验证真实录制下载。
- [x] 新 ADR 取代 ADR-0002；更新 README、alpha spec 范围说明与术语；typecheck / lint / format / Vitest / build / Playwright 全绿。

## Comments

- 2026-12-20 自动验收：typecheck、ESLint、Prettier、生产构建、132 个 Vitest（105 既有 + 27 新增）与 45 个 Chromium Playwright（38 既有 + 7 新增）全部通过。
- 录制 E2E 在浏览器边界注入 `getDisplayMedia` 画布流，其余使用真实 WebCodecs 编码、真实播放器音频管线、OPFS 分片写入与真实下载；产出文件确认为 3840×2160 MP4（`avc1` + `mp4a`）、音轨非静音，命名与取消清理均被断言。真实系统共享弹窗仍需人工冒烟。
- 已知实测局限：本机 Playwright Chromium 的成片视频轨约 61–63 帧 / 3.6s（约 17fps）；安装版 Chrome 约 40fps 且视频轨略短于音频轨。4K60 是捕获目标而非满帧保证，掉帧不触发失败也不会自动降级；该阶段取舍已升级记录在 ADR-0004 与屏幕录制 spec；后续被分片 WebCodecs 路线取代。是否追加「帧率不足即失败」的校验待产品确认。
- 稳定性：4K 录制用例在默认并行下曾抢占 CPU，使既有的歌词时钟断言偶发错过切换点；`playwright.config.ts` 固定 `workers: 1` 后，全量 45 个 Playwright 用例串行 1.2 分钟全部通过。

- 2026-12-20 合并分片实现：原型验证后被产品合并进正式「录制视频」按钮，`MediaRecorderScreenPipeline` 删除，正式链路使用 `ChunkedMp4RecordingPipeline`。原型期间的真实 4 秒海报录制（Chrome 自动选当前标签页）产出 3840×2160、4.02s、2.63MiB MP4，写盘 43 次，164 帧约 38fps，无报错且音轨可解码。`?recording-prototype` 原型入口与临时文件已移除。
- 2026-12-20 再次调整录制入口：舞台「录制视频」按钮现优先使用本机 OBS（`ObsBackend` + `ObsRecordingFlow` + `useObsRecordingFlow`），持久化配置 `src/recording/obsConfig.ts`（地址/密码/场景名，UI 无输入框）。流程与内置录制一致：预检→全屏+纯净+锁定→OBS StartRecord→从头播放→自然结束 StopRecord（等待 outputActive 变 false）→恢复 UI 并提示 OBS 输出路径；Esc/退出全屏停止 OBS 并提示残留文件路径。内置 WebCodecs 分片录制代码保留但未接入 UI；旧的内置录制 E2E 已移除，OBS 流程由 `obsRecordingFlow.test.ts` 的 fake backend 单测覆盖。
