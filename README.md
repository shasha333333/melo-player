# Melo Player

Melo Player 是一个**本地优先的歌词海报播放器**：选择一首本地歌曲，自动解析内嵌的标签、封面与带时间轴歌词，进入以 16:9 海报舞台为主的播放/展示视图。歌曲与预设只留在本机，不联网查询素材，也不需要账号或后端。

> 当前进度：**03 真实音频播放、暂停、结束与重播**。应用可以选择本地音频文件，在本机解析内嵌标签并进入海报舞台，点击播放可听到真实音频并看到已播/总时长；歌词、主题、动效、预设等行为仍由后续 tickets 逐张交付。产品方向见 [spec](.scratch/melo-player-alpha/spec.md)，术语见 [GLOSSARY.md](GLOSSARY.md)。

## 当前能力

- 启动页主操作「选择本地歌曲」打开单文件音频选择器；取消不产生错误或状态变化。
- 选择文件后显示解析中状态；由浏览器端 `music-metadata` 在本机读取音频内嵌的标题、艺术家、专辑、年份（MP3 / FLAC 优先，其他常见格式尽力解析）。
- 解析成功进入默认暂停的海报舞台，只读展示标题、副标题与已存在的身份信息：标题缺失回退到去扩展名的文件名；副标题为空且存在专辑时显示专辑名，否则隐藏；艺术家或年份缺失时干净省略；编号默认不生成也不显示。
- 进入舞台前会验证浏览器确实能解码音频数据：无效、损坏、截断或无法识别的文件留在启动页，显示中文可见错误并可重新选择；错误不会进入不完整舞台。
- 舞台顶部显示 `已播 mm:ss / 总时长 mm:ss` 与一个播放控制：就绪时「播放」；播放中为「暂停」；暂停后可在同一位置「继续播放」；播完停在最后一帧并变为「重播」，点击从头播放，不自动循环。
- 播放位置是唯一权威时钟：播放时由 `requestAnimationFrame` 从真实音频当前位置采样，暂停/结束/错误时停止推进；浏览器拒绝播放或播放中出错时显示可见中文错误，不假装仍在播放，可重试。
- 目前尚无封面展示、歌词、主题、动效、预设或设置抽屉；这些是后续 ticket 的范围。

## 环境要求

- Windows 桌面（alpha 验收环境为最新版 Chrome / Edge）
- 已验证：Node.js `v24.18.0`、npm `11.16.0`
- 包管理一律使用 npm，并提交 `package-lock.json`

## 安装与运行

```bash
npm install
npm run dev
```

开发服务器启动后，终端会打印本地地址（Vite 默认 `http://localhost:5173`）。

### 构建与预览

```bash
npm run build
npm run preview
```

`build` 会先执行 TypeScript 类型检查，再输出生产构建到 `dist/`；预览地址默认为 `http://127.0.0.1:4173`。

### 质量检查

| 命令                   | 作用                                                            |
| ---------------------- | --------------------------------------------------------------- |
| `npm run typecheck`    | TypeScript 严格模式类型检查                                     |
| `npm run lint`         | ESLint（TypeScript、React Hooks、React Refresh）                |
| `npm run format:check` | Prettier 格式检查                                               |
| `npm run format`       | 用 Prettier 写入格式修正                                        |
| `npm test`             | Vitest 单元测试（当前为会话边界测试）                           |
| `npm run test:watch`   | Vitest 监听模式                                                 |
| `npm run test:e2e`     | Playwright 冒烟：自动构建、启动预览并在真实 Chromium 中打开页面 |

首次在这台机器上运行浏览器测试前，如本机还没有 Playwright 的 Chromium：

```bash
npx playwright install chromium
```

Playwright 通过 `playwright.config.ts` 的 `webServer` 自动运行生产构建与预览，不需要手动先开服务器。

## 模块边界

项目遵循 [ADR-0001](docs/adr/0001-local-first-browser-architecture.md)：纯浏览器单页应用，无后端、无运行时 CDN、无在线素材查询；并遵循 [ADR-0002](docs/adr/0002-realtime-poster-not-video-renderer.md)：只做实时歌词海报，当前不做离线视频导出。

- `src/session/`：无界面的 **`MeloPlayerSession`**，即已约定的主测试缝与状态边界。它拥有用户可见状态与用户意图操作，不导入 React 或 DOM。当前负责选歌后的加载/错误/海报状态、标签到 `TrackInfo` 与 `PosterCopy` 的映射与回退、最近选择优先的竞态处理，以及播放状态机（`ready → playing ↔ paused → ended`，播放失败/中断为 `error`）、唯一音频时钟采样、播完停在总时长与重播归零。依赖通过 `MeloPlayerSessionPorts` 注入 `MediaInspector` 与 `AudioEngine` 两个端口，测试使用确定性假端口；后续封面分析与本地存储也会以端口注入。
- `src/media/`：浏览器媒体适配器。`MusicMetadataInspector` 实现 `MediaInspector`，用 `music-metadata` 从用户选中的 `File` 在本机解析标签并用 `decodeAudioData` 验证可解码性与时长完整性；`HtmlAudioEngine` 实现 `AudioEngine`，管理对象 URL 生命周期与真实 `<audio>` 元素、播放/暂停/归零、当前位置，并把 `ended`/`error` 事件转成端口事件。两者都不决定展示规则，也不联网。
- `src/App.tsx`、`src/main.tsx`、`src/views/`、`src/App.css`、`src/index.css`：很薄的组合根与 React 视图层。`App` 创建真实适配器与会话并用 `useSyncExternalStore` 订阅快照，播放中通过 `requestAnimationFrame` 每帧调用会话的 `samplePlaybackClock()` 采样音频位置（不累加独立时钟）；`StartView` 负责选歌入口/加载/错误提示，`PosterStageView` 只读呈现海报文案、时间码与播放按钮，`formatTimecode` 负责 `mm:ss` 格式化。
- `src/**/*.test.ts`：Vitest 测试与源码同置，只通过公共契约（优先是 `MeloPlayerSession`）观察行为。
- `e2e/`：Playwright 测试，只通过真实浏览器中可见的界面、可访问角色与真实文件/存储验证用户旅程，不读取 React 内部状态。`e2e/fixtures/` 是原创合成音频夹具（带标签的短正弦波、无标签短音频、伪装成音频的文本）与生成说明，不含第三方歌曲或版权素材。
- `.scratch/melo-player-alpha/`：本地 issue tracker 中的 spec 与 tickets；`docs/`、`GLOSSARY.md`、`the_beatles_white_album.html` 是决策文档与原始原型参考，运行时不得依赖原型文件。

## 运行时约束

- 不引入运行时 CDN、远程字体、分析或后端服务；核心界面必须可离线自包含（字体等完整自包含在本票之后的视觉/验收票收口）。
- 歌曲音频、标签、封面、歌词与预设只能留在本机。
- 目标是桌面 Chrome / Edge；代码保持标准 Web API，但不把 Firefox / Safari 或移动端作为当前验收门槛。
