# Melo Player

Melo Player 是一个**本地优先的歌词海报播放器**：选择一首本地歌曲，自动解析内嵌的标签、封面与带时间轴歌词，进入以 16:9 海报舞台为主的播放/展示视图。歌曲与预设只留在本机，不联网查询素材，也不需要账号或后端。

> 当前进度：**alpha 已验收；新增一键实时录制视频、右侧垂直进度条与键盘播放队列**。应用已具备只读内置默认预设、可复用的用户预设、工作外观复制隔离、保存、另存为、重命名、删除及只重置外观；工作外观与用户预设会在本机浏览器自动保存，刷新后恢复并回到启动页。应用可以选择本地音频文件，在本机解析内嵌标签、封面与带时间轴歌词并进入 16:9 海报舞台，点击播放可听到真实音频并看到已播/总时长与随音频时钟切换的歌词；设置抽屉可直接编辑或上传 `.lrc` / 纯文本歌词，显式区分已同步、未同步与缺失状态，坏的替换保留旧歌词并报错；支持在桌面 Chromium 授权音乐目录、从中选歌，并为成功应用的有效时间戳歌词写入/覆盖同目录 `.lrc`，下次选歌时静默尝试读取有效侧车；抽屉还可即时编辑标题、艺术家、专辑、年份、副标题与编号，清空字段按规则省略或回退，手动文案不会被主题、动效或重新渲染覆盖；舞台沿用原型的亮纸/暗场配色与排版，抽屉可调节主题、四层呼吸动效与排版显示，支持减少动态、全屏、幽灵线与隐藏 UI 的纯净展示。封面可在设置抽屉中补选或更换，上传失败会保留旧封面。舞台右上角的第三个按钮「录制视频」通过本机 OBS（obs-websocket）完成录制：点击后进入全屏与纯净模式、从歌曲开头播放、由 OBS 的专用场景录制并在歌曲自然播完后停止、恢复界面和提示输出文件路径；`Esc` 或退出全屏会停止 OBS 并提示残留文件路径。内置的浏览器 WebCodecs 分片录制代码仍保留但不再接入按钮。新增右侧垂直进度条（拖动跳转、按住时预览 `mm:ss`）与仅用键盘呼出的播放队列窄抽屉（授权目录顶层音频自然排序，`L` / `Q` 开关、`↑` / `↓` 或点击切歌、`Esc` 收起）；顺序播放时自然播完自动进入下一首，队列末尾停在最后一帧，录制进行中保持录完停住的原有行为。运行时不加载任何外部 CDN、查询在线素材或上传歌曲数据；核心交互可在生产构建中离线重复验证。产品方向见 [alpha spec](.scratch/melo-player-alpha/spec.md)、[屏幕录制 spec](.scratch/melo-player-screen-recording/spec.md) 与 [队列 / 进度条 spec](.scratch/melo-player-queue-progress/spec.md)，术语见 [GLOSSARY.md](GLOSSARY.md)。
> <img width="3840" height="2160" alt="b7f6f68d131d871107a5ae59cc55c0ed" src="https://github.com/user-attachments/assets/2743fe19-c16f-4f26-8d38-2fc951f7b778" />

## 当前能力

- 启动页主操作「选择本地歌曲」打开单文件音频选择器；取消不产生错误或状态变化。
- 选择文件后显示解析中状态；由浏览器端 `music-metadata` 在本机读取音频内嵌的标题、艺术家、专辑、年份（MP3 / FLAC 优先，其他常见格式尽力解析）。
- 解析成功进入默认暂停的海报舞台，展示标题、副标题与已存在的身份信息：标题缺失回退到去扩展名的文件名；副标题为空且存在专辑时显示专辑名，否则隐藏；艺术家或年份缺失时干净省略；编号默认不生成也不显示。
- 设置抽屉「歌曲文字」提供六个受控输入（中文标签「标题」「艺术家」「专辑」「年份」「副标题」「编号」），输入变化立即反映到舞台：清空艺术家/年份/编号即隐藏对应位置；副标题留空时回退显示专辑名，专辑也没有时隐藏；标题清空按缺失回退为去扩展名的文件名，不回退到旧标题标签；编号初始留空隐藏，手动填入任意文字后显示在封面编号位置，清空后再次隐藏。空白或纯空格一律视为缺失，不产生空壳或 `undefined`/`null` 文案；`subtitle`/`serial` 从不由标签自动推导。
- 手动修改的歌曲文字保存在会话的当前歌曲状态里，之后切换主题、调节动效、切换排版、编辑/上传歌词或播放暂停都不会被原始标签覆盖；只有重新选择音频才按新歌标签重新开始。多词输入时聚焦字段保留含空格的原始草稿，失焦后显示去空白后的会话值。
- 进入舞台前会验证浏览器确实能解码音频数据：无效、损坏、截断或无法识别的文件留在启动页，显示中文可见错误并可重新选择；错误不会进入不完整舞台。
- 舞台顶部显示 `已播 mm:ss / 总时长 mm:ss`；右上角设置按钮正下方是同尺寸的图标播放按钮，按状态提供播放、暂停、继续、重播操作并保留可访问名称；单曲队列或播放队列最后一首播完停在最后一帧，点击重播从头播放，不自动循环；播放队列顺序播放时自然播完会自动进入下一首（录制进行中除外）。
- 播放位置是唯一权威时钟：播放时由 `requestAnimationFrame` 从真实音频当前位置采样，暂停/结束/错误时停止推进；浏览器拒绝播放或播放中出错时显示可见中文错误，不假装仍在播放，可重试。
- 右侧控件列下方新增 1px 垂直进度条：28px 宽透明命中带与三个圆形控件圆心对齐，轨道从录制按钮下方 52px 起、高度为容器的 75%，命中带仍延伸至距视口底 18px。1px 轨道、已播段高亮线与 7px 圆点的暖灰褐色均由主题变量派生、随亮纸 / 暗场适配，无阴影边框；悬停 / 拖动时轨道 2px、圆点 1.3 倍。播放时随权威位置逐帧自上而下推进，暂停冻结、结束在底部、就绪在顶部、错误保持当前位置；启动页不存在，纯净模式与录制中随控件列隐藏。
- 进度条是纯鼠标控件（不进 Tab 序、不响应方向键）：在命中带内按下即定位并开始拖动，按住期间不改变播放 / 暂停状态、音频与舞台照常前进，只有圆点与左侧 `mm:ss`（仅当前预览进度，向下取整，无总时长）跟随指针；松手才把真实音频 seek 到目标并提交（播放中继续播、暂停保持暂停、就绪 / 已播完 / 错误变暂停，拖到底部仍是已播完），支持指针捕获，单击同样提交一次，`pointercancel` 取消。
- 播放队列：从授权音乐目录选歌后，以该目录顶层支持格式音频按文件名自然排序的整个列表作为队列（不递归子目录、不读音频标签、不增删改序）；普通单文件选择仍是单曲队列。`L` / `Q` 开关右侧约 260px 的窄抽屉（与设置抽屉互斥、不抢焦点、无遮罩），显示 `QUEUE` + 数量、由文件名规则解析的歌曲名（`艺术家 - 歌曲名` → `歌曲名`，不符合规则回退到去扩展名文件名，单行省略号）与当前行反色高亮；标题与底部提示固定，只有歌曲列表独立滚动。`↑` / `↓` 或点击行切歌：旧海报暂停冻结、目标行显示「载入中…」，成功后原子替换并保留工作外观（歌曲文字 / 歌词 / 封面按新歌重新开始）；切歌前正在播放则新歌从 0 自动播放，否则停在 0 暂停；失败保留旧歌停住并显示中文错误、当前索引不前进、可重试。
- 顺序播放：非录制时一首歌自然播完会自动切到并播放队列下一首，最后一首停在最后一帧、显示重播、不循环；下一首载入失败停住报错、不静默跳过。录制进行中抑制自动切歌，整首录完停在最后一帧、显示重播、不循环，OBS 仍在歌曲自然播完后停止；录制结束回普通界面后再手动重播当前曲目并播完，恢复正常自动下一首。会话层把播放模式建模为状态 + 纯推进策略，预定义 `sequential | shuffle | repeat-one`，本期仅 `sequential` 接通并作为默认，后两者不可达、无切换 UI。
- 音频内嵌封面自动显示在原型封面框中；没有封面时显示不含 White Album 文案或仿白专标识的中性占位封面，并在设置抽屉里给出非阻断的缺失提示。抽屉可补选或更换 PNG、JPEG、WebP 封面；先读取、解码和取色后原子提交。失败时保留旧封面、取色、主题和播放状态并显示中文错误；异步结果被新封面或新歌曲取代时不会提交。手动主题保持不变，但会记住新封面的取色供之后切回「跟随封面」使用。内嵌封面若无法读取或取色，会回退内置配色并在抽屉提示，不会阻断播放。
- 舞台保留原型的 16:9 布局、亮纸与暗场两套调色板、封面框、标题/副标题/歌词排版、顶部元信息与悬浮设置抽屉的视觉语言。
- 四层呼吸动效按原型公式与默认参数运行，时间全部取自音频播放位置（不存在独立的动效累加时钟）：播放时推进，暂停/结束时冻结，继续时从同一位置恢复。
  - 窗影自然光：28s 漂移（位移、缩放与浓度调制），默认浓度 `0.09`（9%）。
  - 封面投影呼吸：6.8s 呼吸周期，默认幅度 `1.0`（100%），并叠加真实音频能量对投影 lift 的影响；能量只在真实音频播放时由 Web Audio 分析器前 18 个频点的均值 / 255 提供。
  - 棉纸颗粒：480×270 低分辨率 Canvas、10fps、默认强度 `0.05`（5%）；刷新 tick 由 `floor(t × fps)` 从音频时钟派生，同一 tick 始终生成同一组确定性种子像素，不依赖随机刷新计数器。
  - 压印斜向扫光：9.5s 周期内 2.8s 扫过，默认不透明度 `0.85`。
- 设置抽屉「模块化呼吸动效层」提供四层各自的开关，以及窗影浓度（2–26%）、呼吸幅度（20–180%）、颗粒强度（1–14%）滑杆与百分比读数，调整实时生效；禁用某层时进入原型对应的静态/关闭状态（投影呼吸关闭时按当前极性使用静态阴影），重新启用立即恢复。
- 设置抽屉「排版元素」可分别显示/隐藏顶部元信息（含时间码）、副标题、单语 LRC 歌词与底部幽灵呼吸线；隐藏用 `visibility: hidden` + 不透明度保留版位，舞台元素不跳动，隐藏内容也不可交互、不被辅助技术读取。排版与动效设置跟随当前工作外观，切换歌曲时保留。
- 幽灵呼吸线默认关闭；开启后在舞台底部绘制原型的 84 段装饰性合成波（`i = 0..84` 共 85 个采样顶点），只由权威音频时钟与真实播放能量驱动，不宣称也不实现真实频谱；暂停冻结，关闭后隐藏且不绘制。
- 支持 `prefers-reduced-motion: reduce`：通过可替换的 `ReducedMotionPreference` 媒体查询端口进入会话并监听变化；窗影漂移、封面投影呼吸、棉纸颗粒、压印扫光与幽灵线静态化/禁用（投影使用当前极性的静态阴影，幽灵线冻结在无能量 `t=0` 的静态波形），时间码、播放位置推进与歌曲信息保持正常。抽屉会显示非阻断说明并暂时禁用动效控件，原有开关与数值原样保留，关闭该系统设置后恢复。
- 从音频内嵌歌词读取原始文本（FLAC/Vorbis `LYRICS` 等由 `music-metadata` 解析的歌词；同步时间轴信息一并提取），按 LRC 规则解析：支持 `[mm:ss.xx]`（百分秒）与 `[mm:ss.xxx]`（毫秒）、行首或行内时间戳、一行多个时间戳拆成多行、按毫秒稳定升序；`[ti:...]`、`[ar:...]` 等元数据标签、空行与无时间戳文字不进入舞台歌词行，但原始文本保留在歌词状态中。至少一条带时间戳的有效歌词行进入 `timed`；无时间戳但有非空文本为 `unsynced`；空白内容为 `missing`。
- 支持在桌面 Chromium 中授权一个音乐文件夹并从中选择音频；浏览器允许且保留目录权限时，会静默尝试读取同目录同名 `.lrc`，仅接受成功解析为 `timed` 的侧车并回填歌词编辑区。点击「重新解析并应用」后，只有有效时间戳歌词会写入/覆盖该 `.lrc`；纯文本及无效时间戳不会保存。目录句柄存于本机 IndexedDB，浏览器要求时需在启动页重新授权；普通单文件选择仍可使用，但不具备同目录读写能力。
- 舞台歌词只呈现「上一行淡字 + 当前高亮行」：活动行是 `timeMs <= 播放位置` 的最后一行，上一行是它的前一行；首个时间戳之前无活动行，恰好到达时间戳时立即切换，行间保持当前行，最后一个时间戳之后保持最后一行直到结束；暂停冻结、继续按当前位置重算。行切换通过双槽保留离场/入场文本并交叉过渡，不参与活动行或时钟判定；仅动画合成层属性，带上下边缘遮罩并遵循减少动态设置，歌词仍按音频时钟切换。无歌词/未同步歌词不会在舞台留下旧行或假同步行。
- 设置抽屉「歌词」显示当前已生效歌词的原始文本（时间戳、元数据标签与空行原样保留）；直接编辑或粘贴后点击「重新解析并应用」，新时间轴立即按当前播放位置重算活动行与上一行，不重进舞台、不重新选歌、不中断或重启播放。处于暂停时仍停在同一位置。
- 歌词三态在抽屉中可见：无歌词时显示非阻断的「歌词缺失」提示与补充方法；没有可用的带词时间戳行、但含可读文字的歌词（纯文本，或只带空/无效时间戳标签的文本）保存到编辑区并标注「未同步」，舞台不显示任何歌词；编辑或上传出有效时间戳后立即转为「已同步」并恢复舞台歌词。已同步歌词改成纯文本也会转为未同步并清除舞台旧行。
- 「上传歌词文件」读取用户选择的 `.lrc` / 纯文本文件并原子替换当前歌词，读取失败、空文件、非法编码/二进制内容、仅元数据或时间戳标签没有歌词文字时保留原歌词且不改变播放状态，在抽屉内显示带文件名的中文错误并保持到重试、更改输入或成功替换。编辑提交无效文本同样保留旧歌词并报错；输入变化会清除旧错误。文件按 UTF-8（含 BOM）或带 BOM 的 UTF-16 严格解码；被较新编辑或选定新歌取代的异步读取不会覆盖当前歌词。
- 设置抽屉「展示控制」提供全屏与隐藏 UI：全屏按钮通过 Fullscreen API 在进入/退出全屏间切换并跟随 `fullscreenchange`（按钮文案在「进入全屏」/「退出全屏」间切换，失败时在抽屉内显示可见错误）；点击「隐藏 UI (H)」进入纯净模式，按 `H` 可在进入/退出之间切换（`Shift+H` 作为大写 H 同样有效），进入时收起/卸载设置抽屉并隐藏播放控件、通过状态区域播报如何恢复，保留海报内容与时间码；`H` 在输入框、滑杆、复选框、下拉框或可编辑区域聚焦时不触发，并忽略长按重复、Ctrl/Alt/Meta 修饰键及输入法合成中的按键。
- 设置抽屉「命名预设」提供内置只读默认预设与本机用户预设：应用预设会复制主题、排版和动效值为当前工作外观，后续调参不会污染来源预设；关联用户预设时「保存预设」显式写回，关联内置预设时保存会要求另存为；另存为和重命名都校验去首尾空格后的非空名称及重名；重命名、删除只允许用户预设，删除当前关联项只清除关联、不丢工作外观；「恢复默认外观」只重置外观并保留当前歌曲及全部预设值。工作外观和命名预设写入 `localStorage`，刷新后恢复预设与草稿但回到启动页，不恢复歌曲素材或播放状态。
- 右上角悬浮按钮可展开/收起设置抽屉；主题选择为中文的「跟随封面」「亮纸」「暗场」三态：
  - 默认「跟随封面」：按封面 32×32 采样平均色与 Rec.601 亮度阈值 `0.54` 选择亮纸或暗场极性，并按约定公式派生中心/边缘背景色；无封面时回退内置亮纸调色板。
  - 手动「亮纸」或「暗场」使用原型固定调色板，之后选择新歌或更换封面仍保持手动选择；切回「跟随封面」会立即按当前封面重新推导。
  - 解析结果把极性与全部 CSS 自定义属性写到舞台的同一个作用域，暗场下的封面派生背景与投影令牌实际生效（修正原型中 `body.dark-gallery` 遮蔽根元素派生值的问题）。
- 设置抽屉「命名预设」之外，舞台右上角还提供第三个悬浮按钮「录制视频」（位于设置按钮与播放按钮下方，快捷键 `V`；输入框内不触发，录制中锁定）。当前该按钮通过本机 OBS 的 `obs-websocket` 5.x 录制：使用 [obsConfig.ts](src/recording/obsConfig.ts) 中的一份持久化连接配置（地址 `ws://127.0.0.1:4455`、密码、场景名；UI 不显示输入框，密码保存在本机源码配置里）。点击后：能力预检（连接、OBS 未在录制、场景存在）→ 进入全屏与 `H` 纯净模式并隐藏光标、锁定 `H/R/Space` 和悬浮按钮 → `SetCurrentProgramScene` + `StartRecord`（等 OBS 真正开始后才继续）→ 从歌曲开头播放；自然播完后 `StopRecord`，等 OBS 的 `GetRecordStatus.outputActive` 真正变为 false 后退出全屏、恢复 UI，并在提示条显示 OBS 返回的输出文件路径。
  - `Esc` / 退出全屏调用同一个 `cancel()`（即停止 OBS）；OBS 无法丢弃半成品，提示条会显示残留文件路径并提示手动删除。预检失败、启动超时、启动失败、歌曲播放失败、停止失败都会释放 WebSocket 并显示中文错误提示；启动失败后若可能已产生文件也会尽量停止并报残留路径。
  - OBS 需由用户事先配置并运行：专用场景负责捕获浏览器窗口/显示器和网页音频；录制分辨率、帧率、编码器、码率、输出目录与文件命名均由 OBS 的配置决定（本机已配 3840×2160 / 60fps 等）。网页只负责流程时机、全屏纯净与锁定；全程本地 WebSocket，不上传任何数据。
  - 早先的浏览器内 WebCodecs 分片录制（`getDisplayMedia` + `mp4-muxer` 分片 fMP4 写入 OPFS；见下面的 `src/media/ChunkedMp4RecordingPipeline.ts`）代码保留但当前录制按钮不再使用，作为未接入 UI 的内置备选；旧的内置录制 Playwright 用例已移除，OBS 录制流程由 fake backend 单元测试覆盖。该功能仅支持最新桌面 Chrome / Edge，相关取舍见 [ADR-0005](docs/adr/0005-obs-websocket-recording-backend.md)，内置分片实现见 [ADR-0004](docs/adr/0004-chunked-webcodecs-recording.md)。
- 音频替换、Preset JSON 导入导出与内置演示不在当前交付范围（对应 Ticket 10、13、14 已标记 `wontfix`）；封面补选/替换、命名预设与本地持久化已交付。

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

### UI 巡检脚本

```bash
# 需要先运行 npm run dev（或设置 MELO_URL 指向已有页面）
npm run inspect:layout
```

`scripts/inspect-layout.mjs` 会在 1440×810 视口下选歌、开关幽灵线、播放并暂停、打开抽屉与进入纯净模式，截图输出到系统临时目录 `melo-layout-check/`。脚本使用可访问角色与状态等待（等待「暂停」/「继续播放」按钮和真实渲染帧）而不是按夹具时长猜固定 sleep；任何一步失败时，`scripts/playwright-diagnostics.mjs` 会先输出页面 URL、标题、所有按钮的 accessible name、暂停按钮数量与舞台主文本，再抛出错误。其他 ad-hoc 巡检脚本可复用 `withFailureDiagnostics`、`collectPageDiagnostics` 与 `logPageDiagnostics`。

## 模块边界

项目遵循 [ADR-0001](docs/adr/0001-local-first-browser-architecture.md)：纯浏览器单页应用，无后端、无运行时 CDN、无在线素材查询；[ADR-0004](docs/adr/0004-chunked-webcodecs-recording.md) 取代了早先“不做视频输出”的决定：仍不写确定性逐帧渲染器，但提供 `getDisplayMedia` + WebCodecs + `mp4-muxer` 分片写入 OPFS 的实时屏幕录制，把当前歌词海报与歌曲音轨在本机录成 MP4。

- `src/session/`：无界面的 **`MeloPlayerSession`**，即已约定的主测试缝与状态边界。它拥有用户可见状态与用户意图操作，不导入 React 或 DOM。当前负责选歌后的加载/错误/海报状态、标签到 `TrackInfo` 与 `PosterCopy` 的映射与回退、最近选择优先的竞态处理、封面素材与缺失状态、三态主题策略与解析后的主题令牌、动效设置与每帧解析结果 `motionFrame`、排版设置 `layout`、幽灵线解析结果 `ghostLineFrame`、减少动态环境偏好 `reducedMotion`、命名预设与工作外观（内置只读、复制隔离、保存/另存为/重命名/删除、恢复默认）、本地存储数据逐项校验与损坏回退、歌词三态 `lyrics` 与按时钟推导的 `lyricDisplay`（activeIndex/activeText/previousText）、歌词抽屉错误 `lyricsError`、通过 `applyLyricsText(rawText)` / `replaceLyricsFile(file)` 原子替换歌词并按当前音频位置重算显示（`clearLyricsError()` 清除已展示错误）、通过 `LyricsSidecarStorage` 端口为目录歌曲读写有效定时歌词、通过 `setTrackInfoField(field, rawValue)` 编辑当前歌曲文字并重新派生 `TrackInfo`/`PosterCopy`（空白按缺失省略、副标题回退专辑、清空标题回退文件名且不回退旧标签）、能量采样（只在真实播放时的时钟采样中读取）、播放状态机（`ready → playing ↔ paused → ended`，播放失败/中断为 `error`）、唯一音频时钟采样、`seekTo(seconds)` 提交音频位置、播完停在总时长与重播归零。它还拥有播放队列状态（条目、当前索引、加载索引、来源与模式）：沿用 04 的 `selectQueueEntry(index)` 手动切歌规则（暂停冻结旧歌、失败保留旧歌、按切歌前播放状态自动播放或暂停），自然播完时通过纯推进策略 `nextQueueIndexAfterEnd` 在 `sequential` 模式下自动进入下一首并播放，`setRecordingActive(active)` 在录制期间抑制自动切歌、录制退出后恢复。依赖通过 `MeloPlayerSessionPorts` 注入 `MediaInspector`、`AudioEngine`、`CoverAnalyzer`、`ReducedMotionPreference`、`LyricsFileReader`、`LyricsSidecarStorage`、`AudioDirectoryLister` 与 `AppearanceStorage`；测试使用确定性假端口，浏览器端通过 `BrowserAppearanceStorage` 读写 `localStorage`。
- `src/lyrics/lyrics.ts`：纯歌词领域模块（无 DOM/React）。定义 `LyricsState`（`missing | timed {rawText, lines} | unsynced {rawText}`）、`parseLyrics(rawText)`（时间戳提取、去标签、多时间戳展开、稳定排序、三态判定）、`getLyricsTextProblem(rawText)`（区分空文本与没有可读歌词文字的替换输入）与 `resolveLyricDisplay(lyrics, positionSeconds)`（由权威时钟推导活动行索引、高亮行与上一行）。
- `src/theme/posterTheme.ts`：纯主题领域模块（无 DOM/React）。定义 `ThemeStrategy`（`follow-cover | light-paper | dark-gallery`）、`Polarity`、原型两套调色板令牌、Rec.601 亮度函数、`0.54` 阈值与亮/暗派生色公式；`resolveTheme(strategy, coverAnalysis)` 返回 `{ strategy, polarity, tokens }`，会话快照直接携带该解析结果。
- `src/motion/`：纯动效领域与 Canvas 绘制。`posterMotion.ts` 定义 `PosterMotionSettings`、原型默认值 `DEFAULT_POSTER_MOTION`、控制范围 `MOTION_SLIDER_RANGES`，并把 `{ timeSeconds, energy, polarity, shadowRgb, reducedMotion }` 解析为 `PosterMotionFrame`（窗影的 opacity/位移/缩放、投影呼吸的 lift/boxShadow、颗粒 opacity/tick、扫光的 opacity/translateX；`reducedMotion` 时全部进入静态/关闭状态）。`ghostLine.ts` 定义 84 段装饰性合成波的归一化点集与解析器（含减少动态冻结在 `t=0` 无能量波形），`ghostLineCanvas.ts` 负责按 Canvas 尺寸/DPR 绘制。`paperGrainCanvas.ts` 按 tick 生成确定性种子像素并写入 Canvas。
- `src/layout/posterLayout.ts`：纯排版设置模块。`PosterLayoutSettings` 保存 `showTopMeta`、`showSubtitle`、`showLyrics`、`showGhostLine`（默认前三项开、幽灵线关），`withLayoutVisibility` 返回不可变更新。
- `src/queue/songQueue.ts`：纯播放队列领域模块（无 DOM/React）。定义 `SongQueueState`（条目、当前索引、加载索引、`single | directory` 来源、降级提示、`mode`）与 `SongQueuePlayMode = 'sequential' | 'shuffle' | 'repeat-one'`；`parseSongTitle` 实现文件名 → 歌曲名规则，`isSupportedAudioFileName` / `sortAudioFilesNaturally` 供目录枚举使用，`nextQueueIndexAfterEnd` 是只有 `sequential` 接通的纯推进策略（末项返回 `null`），`shuffle` / `repeat-one` 仅预留模式名、不可达。
- `src/environment/ReducedMotionMediaQuery.ts`：`ReducedMotionPreference` 端口的浏览器适配器，用 `window.matchMedia('(prefers-reduced-motion: reduce)')` 读取当前偏好并订阅 `change` 事件。
- `src/media/`：浏览器媒体适配器。`MusicMetadataInspector` 实现 `MediaInspector`，用 `music-metadata` 从用户选中的 `File` 在本机解析标签、内嵌封面（优先 front cover）与内嵌歌词（优先读取原生标签中的原始歌词文本，缺失时用 `lyricsToLrc` 由 `common.lyrics` 的同步行重建；提取同步类型），并用 `decodeAudioData` 验证可解码性与时长完整性；`CanvasCoverAnalyzer` 实现 `CoverAnalyzer`，把封面画到 32×32 采样画布取平均 RGB 并计算 Rec.601 亮度摘要；`HtmlAudioEngine` 实现 `AudioEngine`，管理对象 URL 生命周期与真实 `<audio>` 元素、播放/暂停/归零、真实 `seek(seconds)`、当前位置，并在首次播放时懒创建 Web Audio `AnalyserNode`（fftSize 256）以提供前 18 个频点的实时能量，把 `ended`/`error` 事件转成端口事件；`TextLyricsFileReader` 实现 `LyricsFileReader`，严格解码 UTF-8（含 BOM）与带 BOM 的 UTF-16，并拒绝不可读、非法编码或含二进制控制字符的内容，解码文本仍交由会话的歌词有效性校验决定是否提交；`BrowserAudioDirectory` 通过 File System Access API 选择目录、从该目录的原生文件选择器选歌并读写同名 `.lrc`，用 IndexedDB 尝试保存目录句柄及恢复权限，并实现 `AudioDirectoryLister`：按支持扩展名枚举目录顶层音频、以文件名自然排序（不递归、不读标签），权限或读取失败返回不可用。适配器不联网。`HtmlAudioEngine` 还实现 `RecordingAudioTap`，通过 `MediaStreamAudioDestinationNode` 从播放器音频管线接出录制音轨并保留本机监听；`RealtimeScreenRecording.ts` 负责异步能力探测（WebCodecs H.264/AAC 配置、`MediaStreamTrackProcessor`、OPFS）、`getDisplayMedia` 约束（video-only、cursor never、preferCurrentTab）与 Blob 下载；`ChunkedMp4RecordingPipeline.ts` 把共享画面镜像到 3840×2160 离屏 Canvas（整幅等比适配不裁切），用 WebCodecs `VideoEncoder`/`AudioEncoder` 编码、`mp4-muxer` 分片并经 64 KiB `StreamTarget` 写入 OPFS；它限制编码队列以避免内存堆积、统一音视频时间戳、处理共享停止/编码错误/写盘失败与资源释放，结束时交回 OPFS `File`。
- `src/App.tsx`、`src/main.tsx`、`src/views/`、`src/App.css`、`src/index.css`：很薄的组合根与 React 视图层。`App` 创建真实适配器与会话并用 `useSyncExternalStore` 订阅快照，播放中通过 `requestAnimationFrame` 每帧调用会话的 `samplePlaybackClock()` 采样音频位置与能量（不累加独立时钟）；`StartView` 负责单文件/已授权目录选歌入口、加载与权限/错误提示；`PosterStageView` 把会话解析出的主题类/属性与 CSS 变量写到舞台作用域，呈现内嵌封面或中性占位封面、海报文案、时间码与播放按钮，按 `layout` 给可隐藏元素加 `.hidden-el`，并持有纯净模式（`H` 键、隐藏 UI）状态；`usePosterMotionRenderer` 是命令式逐帧渲染层，只把 `motionFrame`/`ghostLineFrame` 写到 DOM 样式、颗粒 Canvas 与幽灵线 Canvas（含 ResizeObserver 适配）；`useFullscreenToggle` 封装 Fullscreen API 状态与可见错误提示；`SettingsDrawer` 是悬浮设置按钮与抽屉外壳（歌曲文字编辑、主题三态、四层动效开关/滑杆/读数、排版四开关、封面缺失提示、歌词编辑器入口、展示控制按钮）；`TrackInfoEditor` 是六个歌曲文字字段的受控表单（中文标签、即时提交、聚焦字段的原始草稿）；`LyricsEditor` 呈现歌词三态提示、原文编辑区、「重新解析并应用」与「上传歌词文件」入口，用中文标签和错误区域反馈；`formatTimecode` 负责 `mm:ss` 格式化。`useScreenRecordingFlow` 经注入的 `ScreenRecordingFlow` 驱动录屏；`PosterStageView` 渲染设置/播放下方第三个「录制视频」按钮、录制中 `cursor: none`、锁定快捷键与录制提示条；`SettingsDrawer` 接受录制控制位点与锁定状态，开关状态上提到舞台并由 `openDrawer` 控制。`VerticalProgressBar` 呈现主题感知的 1px 轨道并处理指针拖动与按住时的 `mm:ss` 预览；`QueueDrawer` 呈现 `QUEUE` 标题 / 数量、可点击曲目行（标题与提示固定、只有列表独立滚动，目标行显示「载入中…」）；`PosterStageView` 处理 `L` / `Q` / `Esc` / `↑` / `↓` 队列键，并在录制进入 / 退出时通过 `onRecordingActiveChange` 通知会话抑制与恢复自动切歌。
- `src/recording/`：无界面的录制领域与编排。`recordingFile.ts` 负责成片文件名清洗、时间戳与空歌名回退；`recordingSupport.ts` 统一含「OBS / 降低规格」建议的失败文案；并新增 OBS 录制模块：`ObsBackend.ts`（`RecordingBackend` 的 obs-websocket 实现：preflight/start/stop/cancel/dispose，stop 会等 outputActive 真正结束）、`obsRecordingFlow.ts`（与内置流程同一套全屏/纯净/锁定/提示条语义的 OBS 编排）、`obsConfig.ts`（唯一的持久化 OBS 连接配置而不提供 UI 输入）；`ObsRecordingFlow` 经 `useObsRecordingFlow` 接到舞台录制按钮。`recordingFlow.ts` 的 `ScreenRecordingFlow`（内置分片录制，当前未接入 UI）拥有录制阶段（请求共享 → 准备 → 录制 → 收尾）、探测/共享失败、自然结束下载、`Esc`/退出全屏/停止共享/播放或编码失败的同一清理路径；浏览器与播放通过 `RecordingFlowDeps` 注入，另有确定性单元测试。
- `src/**/*.test.ts`：Vitest 测试与源码同置，只通过公共契约（优先是 `MeloPlayerSession`）观察行为。
- `scripts/`：开发者辅助脚本（不属于运行时）。`inspect-layout.mjs` 是状态驱动的浏览器 UI 巡检入口，`playwright-diagnostics.mjs` 提供失败时的页面状态诊断工具。
- `e2e/`：Playwright 测试，只通过真实浏览器中可见的界面、可访问角色与真实文件/存储验证用户旅程，不读取 React 内部状态。`e2e/motion.spec.ts` 用真实音频播放验证四层随时间推进、暂停冻结、抽屉开关/滑杆与样式/读数变化；`e2e/layout.spec.ts` 验证排版开关、隐藏后版位稳定、幽灵线绘制/暂停冻结/开关、纯净模式与 `H` 键、浏览器全屏切换、真实 `prefers-reduced-motion` 媒体查询下的静态化与时间码推进，以及垂直进度条显示 / 拖动跳转与单曲队列抽屉的键盘 / 互斥 / 纯净模式行为；`e2e/lyrics.spec.ts` 用原创含内嵌时间歌词的 FLAC 夹具验证首个时间戳前无歌词、播放时逐行切换、暂停冻结、最后一行保持到结束，以及无歌词歌曲不残留假歌词；`e2e/lyrics-editor.spec.ts` 用真实编辑、真实文件选择器上传、暂停在已知播放位置后的重新解析、无效文本提交与失败保留草稿，验证缺失→已同步、已同步↔未同步、当前活动行更新、错误保留旧歌词，以及带 BOM 的 UTF-16 文件可读和二进制/非法 UTF-8/控制字符文件被拒绝；`e2e/lyrics-sidecar.spec.ts` 在 Chromium 中模拟目录授权，验证有效 timed 文本同名写入/覆盖、纯文本不覆盖以及重新选择歌曲后自动回填；`e2e/queue.spec.ts` 用模拟授权目录验证自然排序的队列列出、点击 / `↑` / `↓` 切歌与播放状态延续；`e2e/track-info-editor.spec.ts` 在真实抽屉里逐字段编辑、清空与输入多词文本，验证舞台标题/副标题/身份/编号即时变化及专辑回退，并在切换主题、动效与排版后仍保留手动文案。`e2e/fixtures/` 是原创合成音频夹具（带标签的短正弦波、无标签短音频、伪装成音频的文本、带内嵌浅色/深色封面的短音频、带内嵌时间轴歌词的 FLAC）与生成说明，不含第三方歌曲或版权素材。`e2e/recording.spec.ts` 用注入的假 `getDisplayMedia` 画布流 + 真实 WebCodecs 编码/真实音频管线/OPFS/下载验证第三按钮排布、4K MP4 文件头与命名、音轨非静音、能力不支持、共享取消/失败、`Esc`/退出全屏取消与停止共享中止（使用安装版 Chrome 通道）。
- `.scratch/melo-player-alpha/`、`.scratch/melo-player-screen-recording/` 与 `.scratch/melo-player-queue-progress/`：本地 issue tracker 中的 alpha spec/tickets、屏幕录制与播放队列 / 进度条功能的 spec/tickets；`docs/`、`GLOSSARY.md`、`the_beatles_white_album.html` 是决策文档与原始原型参考，运行时不得依赖原型文件。

## 运行时约束

- 不引入运行时 CDN、远程字体、分析或后端服务；核心界面必须可离线自包含（网络请求为零；四套字体的自托管在后续验收票收口）。
- 歌曲音频、标签、封面、歌词与预设只能留在本机；录制成片也只在本机生成并经浏览器下载，不上传。
- 目标是桌面 Chrome / Edge；代码保持标准 Web API，但不把 Firefox / Safari 或移动端作为当前验收门槛。
