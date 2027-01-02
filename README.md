# Melo Player · 会跟着音乐走的歌词海报

把一首本地歌曲放进浏览器，封面、歌名和同步歌词就能组成一张 16∶9 的动态海报。可以把它投到副屏上听歌，也可以用本机 OBS 把完整播放过程录成视频。

当前版本 **v1.0.0-rc.1** · [版本记录](docs/CHANGELOG.md) · [开发接口速查](docs/api.md) · [模块边界](docs/architecture.md) · [开发进度](docs/progress.md)

## 第一次打开

1. 按下方[安装与运行](#安装与运行)启动项目，用桌面版 Chrome 或 Edge 打开开发地址。
2. 先选一首带封面和时间轴歌词的歌。没有内嵌歌词时，可在「设置 → 歌曲 → 歌词」导入 LRC 文件。歌词字体、高亮和计时在「设置 → 歌词」调整。授权整个音乐目录后，还可以切歌和搜索队列。
3. 按 `H` 隐藏操作控件，按空格暂停或继续。播放和看歌词无需安装 OBS，也不用创建配置文件。

普通 LRC 也可生成逐字高亮。按[本机引擎安装说明](docs/lyric-alignment.md)准备模型，在[歌曲 → AI 逐字对齐](docs/ui/歌曲-AI逐字对齐.md)配对并生成。该功能默认关闭。

<img width="3840" height="2160" alt="Melo Player 歌词海报播放界面" src="https://github.com/user-attachments/assets/2743fe19-c16f-4f26-8d38-2fc951f7b778" />

## 功能

- **播放**：单文件或授权音乐目录选歌；启动时恢复上次播放的歌曲（不自动播放）
- **队列**：目录顶层音频按文件名排序，顺序播放，支持模糊搜索
- **歌词**：内嵌歌词与同目录 `.lrc`，可编辑、上传
- **封面** 默认按 iTunes 默认地区、香港、台湾的顺序查询，各地区先搜专辑再搜歌名。通过 opencc-js 辅助繁简匹配，首批有候选的结果按顺序尝试，失败时保留原图。可在「封面素材」粘贴图片直链替换。仅保存直链，重开歌曲时联网取图。选择或粘贴的本地图片和歌曲文字按原音频文件保存在浏览器。
- **在线歌词** 可在「配置管理 → 歌词搜索」调整来源顺序、关闭自动联网或设置简繁体显示。默认优先本地歌词，联网检索时优先 AMLL 增强歌词，再尝试 LRCLIB。「歌曲 → 歌词」支持候选预览、应用、恢复和逐曲校准。手动选定并记住的直链优先。[开发计划](.scratch/online-lyrics/spec.md)
- **4∶3 封面** 在「封面导出」切换六种版式，双击缩略图在左侧预览，或固定一帧歌词剧照。无专辑图时也能选择无图排印。导出 1440 × 1080 PNG。
- **设置** 在「歌曲」「画面」「效果」「歌词」「导出」五页之间切换。点分组标题可折叠，点标题右侧的回转箭头只恢复该组参数。底部可全屏或隐藏界面。
- **外观**：三态主题、四层呼吸动效、排版开关、命名预设、封面替换
- **画面与听感** 可选[33 套搭配](docs/atmosphere.md)，也可独立选择背景、封面效果、可视化、歌词样式与听感，叠加漏光、遮幅、细颗粒和暗角。可单独调节各项强度。
- **自定义搭配** 可给电影字幕加逐字柔光，选用左右分栏或沉浸歌词，调整配色和色温。点面板右上角的调节图标管理预设或锁定随机项目。新预设同时保存画面、效果和歌词样式。
- **展示**：全屏、纯净模式、减少动态支持
- **录制**：在本地开发模式下连接 OBS 录制整首歌，详见[录制配置](#录制配置)

详细行为见 [docs/features.md](docs/features.md)。

## 配置与记忆

按默认键 `K` 或点击设置顶部的配置管理图标进入 `/config`。在「快捷键」录入、清除或停用按键。在「可选项」按已启用和未启用筛选，点击预览，保存后生效。「封面搜索」可调整顺序、是否带歌手和手动重新搜索的候选数，也可关闭自动搜索。JSON 导入和恢复默认先更新草稿，导出包含快捷键、可选项和封面搜索规则。

使用同一浏览器和站点地址可恢复偏好、导出设置、页面位置和选项筛选。切换端口或清除网站数据会影响恢复。配置草稿、录制状态、纯净模式和剧照定格不自动恢复。静态托管请把 `/config` 回退到 `index.html`。

## 默认快捷键

| 按键 | 作用 |
| --- | --- |
| `K` | 打开或关闭配置管理 |
| `Space` | 播放 / 暂停 |
| `R` | 随机切换到队列中的另一首歌（单曲时无操作） |
| `L` / `Q` | 开关播放队列 |
| `↑` / `↓` | 队列打开时切歌 |
| `/` | 搜索队列 |
| `Esc` | 收起队列；录制中为取消录制 |
| `H` | 进入 / 退出纯净模式 |
| `M` / `Shift+M` | 下一个 / 上一个背景，保留歌词样式和听感 |
| `N` | 随机应用搭配，保留锁定项目 |
| `0` | 还原全部视听效果、配色和舞台布局 |
| `V` | 开始录制（仅限已配置 OBS 的本地开发模式） |

## 环境要求

- Windows 桌面，最新版 Chrome / Edge
- 已验证：Node.js `v24.18.0`、npm `11.16.0`
- 包管理使用 npm，提交 `package-lock.json`

## 安装与运行

Windows 首次运行 `npm ci` 安装依赖后，在项目根目录用 PowerShell 运行一次 `.\scripts\build-launcher.ps1`，生成 `scripts\Melo Player.exe`。保留 EXE 在原目录，可为它创建桌面快捷方式。双击后会在后台启动开发服务并打开默认浏览器。关闭网页后，右键系统托盘里的 M 图标选择「退出并停止服务」。如果已有播放器在运行，EXE 只打开网页，服务仍由原来的进程管理。

也可以双击 [Melo Player.cmd](scripts/Melo%20Player.cmd) 在终端中启动，关闭终端即可停止。

```bash
npm ci
npm install opencc-js   # 封面检索繁简归一化依赖（未安装时回退到内置单字映射）
npm run dev             # 默认 http://localhost:5173
npm run build           # 类型检查 + 生产构建到 dist/
npm run preview         # 默认 http://127.0.0.1:4173
```

### 录制配置

**只听歌无需配置 OBS。** 录制功能仅支持本机开发服务（双击启动脚本或运行 `npm run dev`）。生产构建和 `npm run preview` 可以播放音乐和显示歌词，但不能调用 OBS 录制。

在 OBS 中启用 WebSocket 5.x 服务和身份验证，创建一个捕获浏览器画面与网页音频的场景。分辨率、帧率、编码和输出目录都在 OBS 里设置。

1. 在 `src/recording/` 下复制 [obsConfig.example.ts](src/recording/obsConfig.example.ts)，新文件命名为 `obsConfig.ts`。已有配置请保留。
2. 填入本机 OBS 的 WebSocket 地址、密码和场景名。配置文件已被 Git 忽略。
3. 在本机运行或重启 `npm run dev`，选歌后按 `V` 录制。

录制完成横幅显示 5 秒后自动收起，可提前关闭。取消和错误信息保留到手动关闭或下一次录制。录制时 `Esc` 始终可取消。

如果按 `V` 后提示缺少配置，先检查文件名和启动命令。开发服务器会向浏览器提供配置内容，请勿向其他设备开放，也不要把密码写入示例文件。

## 开发目录

| 位置 | 用途 |
| --- | --- |
| [src/App.tsx](src/App.tsx) 与 [src/session/](src/session/) | 组装浏览器依赖，管理选歌、播放、队列和编辑状态 |
| [src/config/](src/config/) 与 [配置编辑器](src/views/config/) | 默认值、快捷键、选项校验、本地保存与预览 |
| [src/views/](src/views/) 与 [src/atmosphere/](src/atmosphere/) | 海报、设置面板、视觉渲染与听感 |
| [src/export/](src/export/) 与 [src/recording/](src/recording/) | 封面 PNG 与 OBS 录制 |
| [docs/](docs/) 与 [.scratch/](.scratch/) | 使用说明、接口、架构决策与分功能票据 |
| [e2e/](e2e/) 与 [scripts/](scripts/) | 浏览器回归、合成音频与布局巡检 |

单元测试与源码同目录，Vitest 共用 [Vite 配置](vite.config.ts)。浏览器测试使用 [e2e/playwright.config.ts](e2e/playwright.config.ts)，失败跟踪保存在本机的 `.scratch/local/test-results/`。Prettier 选项在 [package.json](package.json) 中。运行单个浏览器测试可用 `npm run test:e2e -- lyrics.spec.ts`。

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

- 不引入运行时 CDN、远程字体、分析或后端服务；本地播放可离线使用。查找增强歌词时从 GitHub 读取 AMLL 公开索引并在本机匹配，命中后读取 TTML。自动搜歌词会访问 LRCLIB，自动搜封面会访问 iTunes，导入封面需要访问图片服务器，录制需要连接本机 OBS。
- 封面搜索按配置向 iTunes 发送专辑名、歌名或歌手。同步歌词搜索独立向 LRCLIB 发送歌名和可用的歌手信息。歌名缺失时使用去掉扩展名的文件名。音频、歌词与预设留在本机；OBS 录制文件保存在本机配置的输出目录。
- 目标是桌面 Chrome / Edge；代码保持标准 Web API，但不把 Firefox / Safari 或移动端作为当前验收门槛。

## 文档

- [开发进度](docs/progress.md) · [氛围使用说明](docs/atmosphere.md) · [33 种模式规格矩阵](docs/atmosphere-matrix.md)
- [功能行为](docs/features.md)
- [模块边界](docs/architecture.md) · [后续想法与限制](docs/atmosphere-ideas.md)
- [术语表](GLOSSARY.md)
- [架构决策](docs/adr/)
- 规格与票据：[配置管理](.scratch/config-editor/spec.md) · [封版清单](.scratch/release-1.0/spec.md) · [alpha](.scratch/melo-player-alpha/spec.md)、[屏幕录制](.scratch/melo-player-screen-recording/spec.md)、[队列与进度条](.scratch/melo-player-queue-progress/spec.md)、[观赏模式与听感](.scratch/melo-player-atmosphere/spec.md)、[自定义视听搭配](.scratch/melo-player-mix/spec.md)、[4∶3 封面](.scratch/melo-player-cover/spec.md)

## 不在当前范围

音频替换、预设 JSON 导入导出、内置演示（Ticket 10、13、14 标记 `wontfix`）。
