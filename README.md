# Melo Player

Melo Player 是一个**本地优先的歌词海报播放器**：选择一首本地歌曲，自动解析内嵌的标签、封面与带时间轴歌词，进入以 16:9 海报舞台为主的播放/展示视图。歌曲与预设只留在本机，不联网查询素材，也不需要账号或后端。

> 当前进度：**01 工程骨架与可运行空壳**。应用目前只提供可启动的 Melo Player 外壳与最小无界面会话；选歌、播放、歌词、主题、预设等行为由后续 tickets 逐张交付。产品方向见 [spec](.scratch/melo-player-alpha/spec.md)，术语见 [GLOSSARY.md](GLOSSARY.md)。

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

- `src/session/`：无界面的 **`MeloPlayerSession`**，即已约定的主测试缝与状态边界。它拥有用户可见状态与用户意图操作，不导入 React 或 DOM。当前只实现启动状态；后续浏览器能力（媒体检查、音频、封面分析、本地存储）将通过端口注入，测试使用确定性假端口。
- `src/App.tsx`、`src/main.tsx`、`src/App.css`、`src/index.css`：很薄的 React 视图层，只读取会话快照并渲染；当前是 Melo Player 品牌空壳。
- `src/**/*.test.ts`：Vitest 测试与源码同置，只通过公共契约（优先是 `MeloPlayerSession`）观察行为。
- `e2e/`：Playwright 测试，只通过真实浏览器中可见的界面、可访问角色与真实文件/存储验证用户旅程，不读取 React 内部状态。
- `.scratch/melo-player-alpha/`：本地 issue tracker 中的 spec 与 tickets；`docs/`、`GLOSSARY.md`、`the_beatles_white_album.html` 是决策文档与原始原型参考，运行时不得依赖原型文件。

## 运行时约束

- 不引入运行时 CDN、远程字体、分析或后端服务；核心界面必须可离线自包含（字体等完整自包含在本票之后的视觉/验收票收口）。
- 歌曲音频、标签、封面、歌词与预设只能留在本机。
- 目标是桌面 Chrome / Edge；代码保持标准 Web API，但不把 Firefox / Safari 或移动端作为当前验收门槛。
