# Melo Player

**本地优先的歌词海报播放器**：选一首本地歌曲，自动解析标签、封面与带时间轴歌词，进入 16:9 海报舞台。歌曲与预设只留在本机，无账号、无后端、不联网查素材。

<img width="3840" height="2160" alt="b7f6f68d131d871107a5ae59cc55c0ed" src="https://github.com/user-attachments/assets/2743fe19-c16f-4f26-8d38-2fc951f7b778" />

## 功能

- **播放**：单文件或授权音乐目录选歌；启动时恢复上次播放的歌曲（不自动播放）
- **队列**：目录顶层音频按文件名排序，顺序播放，支持模糊搜索
- **歌词**：内嵌歌词与同目录 `.lrc`，可编辑、上传
- **外观**：三态主题、四层呼吸动效、排版开关、命名预设、封面替换
- **展示**：全屏、纯净模式、减少动态支持
- **录制**：通过本机 OBS 一键录制整首歌

详细行为见 [docs/features.md](docs/features.md)。

## 快捷键

| 按键 | 作用 |
| --- | --- |
| `Space` | 播放 / 暂停 |
| `R` | 重播 |
| `L` / `Q` | 开关播放队列 |
| `↑` / `↓` | 队列打开时切歌 |
| `/` | 搜索队列 |
| `Esc` | 收起队列；录制中为取消录制 |
| `H` | 进入 / 退出纯净模式 |
| `V` | 开始录制 |

## 环境要求

- Windows 桌面，最新版 Chrome / Edge
- 已验证：Node.js `v24.18.0`、npm `11.16.0`
- 包管理使用 npm，提交 `package-lock.json`

## 安装与运行

```bash
npm install
npm run dev       # 默认 http://localhost:5173
npm run build     # 类型检查 + 生产构建到 dist/
npm run preview   # 默认 http://127.0.0.1:4173
```

### 录制配置

录制需要先配置并运行 OBS（obs-websocket 5.x）：专用场景捕获浏览器画面与网页音频，分辨率、帧率、编码和输出目录都在 OBS 里设置。

复制 `src/recording/obsConfig.example.ts` 为 `obsConfig.ts`，填入 OBS 的地址、密码和场景名。`obsConfig.ts` 已忽略，不会提交。


## 质量检查

| 命令 | 作用 |
| --- | --- |
| `npm run typecheck` | TypeScript 类型检查 |
| `npm run lint` | ESLint |
| `npm run format:check` | Prettier 格式检查 |
| `npm run format` | 写入格式修正 |
| `npm test` | Vitest 单元测试 |
| `npm run test:watch` | Vitest 监听模式 |
| `npm run test:e2e` | Playwright 端到端测试（自动构建并启动预览） |
| `npm run inspect:layout` | UI 截图巡检（需先运行 `npm run dev`） |

首次运行端到端测试前：`npx playwright install chromium`。

## 运行时约束

- 不引入运行时 CDN、远程字体、分析或后端服务；核心界面必须可离线自包含（网络请求为零；四套字体的自托管在后续验收票收口）。
- 歌曲音频、标签、封面、歌词与预设只能留在本机；录制成片也只在本机生成并经浏览器下载，不上传。
- 目标是桌面 Chrome / Edge；代码保持标准 Web API，但不把 Firefox / Safari 或移动端作为当前验收门槛。

## 文档

- [功能行为](docs/features.md)
- [模块边界](docs/architecture.md)
- [术语表](GLOSSARY.md)
- [架构决策](docs/adr/)
- 规格与票据：[alpha](.scratch/melo-player-alpha/spec.md)、[屏幕录制](.scratch/melo-player-screen-recording/spec.md)、[队列与进度条](.scratch/melo-player-queue-progress/spec.md)

## 不在当前范围

音频替换、预设 JSON 导入导出、内置演示（Ticket 10、13、14 标记 `wontfix`）。