# Melo Player 开发接口速查

项目在浏览器内运行。这里列的是应用内部的 TypeScript 接口，没有 HTTP 路由或对外发布的 SDK。以下示例假设文件位于 `src/`。完整装配见 [App.tsx](../src/App.tsx)。

## 从选歌到播放

复用应用的 [MeloPlayerSession](../src/session/MeloPlayerSession.ts)。如果需要单独装配，例如在测试中，按 [MeloPlayerSessionPorts](../src/session/MeloPlayerSession.ts) 注入依赖。

```ts
import { MeloPlayerSession } from './session/MeloPlayerSession'
import type { MeloPlayerSessionPorts } from './session/MeloPlayerSession'

export function connectPlayer(ports: MeloPlayerSessionPorts) {
  const session = new MeloPlayerSession(ports)
  let previousError: string | null = null
  const unsubscribe = session.subscribe(() => {
    const { errorMessage, lyricsError, coverError } = session.getSnapshot()
    const error = errorMessage ?? lyricsError ?? coverError
    if (error && error !== previousError) console.warn(error)
    previousError = error
  })

  async function open(file: File) {
    await session.selectAudioFile(file)
    const { song, errorMessage } = session.getSnapshot()
    if (errorMessage) throw new Error(errorMessage)
    return song?.poster.title
  }

  return { session, open, unsubscribe }
}
```

选歌后停在起点。由用户的播放按钮调用 `await session.play()`。React 视图用 `useSyncExternalStore(session.subscribe, session.getSnapshot)` 订阅只读快照。示例的 `unsubscribe()` 只解除这一个监听。会话与音频引擎应长驻，避免在组件每次渲染时创建。

| 调用 | 结果与约束 |
| --- | --- |
| `selectAudioFile(file, source?)` | 返回 `Promise<void>`。默认 `'file-picker'`。仅对授权目录顶层文件传 `'directory'`。读取期间看 `loadingFileName`，成功后 `screen === 'poster'` 且播放状态为 `ready`。 |
| `selectQueueEntry(index)` | 从 0 开始，返回 `Promise<void>`。加载中看 `queue.loadingIndex`。成功后保留切歌前的播放意图，失败保留原海报和索引。已被新选择取代的读取结果会被丢弃。 |
| `play()`、`replay()`、`pause()` | 前两者返回 `Promise<void>`，分别播放或从头重播。暂停同步执行。结果看 `song?.playback.status`，可取 `ready / playing / paused / ended / error`。 |
| `seekTo(seconds)` | 同步提交，范围限制在 0 到总时长。拖动时只预览，松开后提交一次。 |
| `samplePlaybackClock()` | 播放期间由现有动画帧循环采样。位置来自音频引擎，以秒为单位。不要另起计时器推算歌词。 |
| `setRecordingActive(active)` | 录制期间阻止自然播完自动切歌。结束或取消后恢复为 `false`。 |

**判断成功**　选歌和播放的常见失败写入快照，Promise 完成也可能表示操作被取代。并发操作以最后一次有效选择为准。

## 编辑歌曲与歌词

| 调用 | 数据和副作用 |
| --- | --- |
| `setTrackInfoField(field, text)` | 支持 `title / artist / album / year / subtitle / serial`。重算当前海报，不写音频标签。 |
| `applyLyricsText(rawText)` | 立即解析并按当前位置重算。仅目录歌曲的有效定时歌词排队写入同名 `.lrc`，写盘失败见 `lyricsError`。 |
| `replaceLyricsFile(file)` | 返回 `Promise<void>`。读取 UTF-8 或带 BOM 的 UTF-16。成功替换当前歌词，上传本身不覆盖同名文件。 |
| `replaceCover(file, link?, signal?)` | 本地图片临时生效。直链先调用 [readCoverLink](../src/media/coverLink.ts) 得到 `{ file, url }`，再传入文件、URL 和取消信号。查看 `coverError` 与 `song?.coverStorage`。 |
| `restoreEmbeddedCover()`、`retryCoverStorage()` | 分别恢复原封面并清除已记忆的直链副本，或重试失败的存储操作。 |

如果只需要歌词解析，可以直接使用[纯函数](../src/lyrics/lyrics.ts)。行时间戳字段 `timeMs` 是毫秒，查询位置是秒。

```ts
import { parseLyrics, resolveLyricDisplay } from './lyrics/lyrics'

const lyrics = parseLyrics('[00:01.00]第一行\n[00:03.50]第二行')
const display = resolveLyricDisplay(lyrics, 3.5)
console.log(display.activeText)
// activeIndex 为 1，activeText 为「第二行」，previousText 为「第一行」
```

`lyrics.kind` 有 `missing`、`unsynced`、`timed` 三态。无活动行时 `activeIndex` 为 -1，文字字段为 `null`。

## 快捷键与可选项

[配置编辑器](../src/views/config/ConfigPanel.tsx) 在 /config 编辑草稿。[runtime.ts](../src/config/runtime.ts) 校验导入数据、保存本地配置，并为菜单和随机操作提供可用选项。预览参数临时传给 useAtmosphere，持久化只读取播放偏好。

- [shortcuts.ts](../src/config/shortcuts.ts) 定义播放器快捷键。每个动作可配置多个键名，字母用大写，组合键如 `Shift+M`。同一按键只能分配给一个动作。随机切歌和随机背景分别由 randomTrack 和 randomBackground 控制，整套随机搭配只通过按钮触发。
- [options.ts](../src/config/options.ts) 定义设置分类、主题、效果分组、字体与导出选项。[modes.ts](../src/config/modes.ts) 定义内置预设、背景、可视化与听感。[mixOptions.ts](../src/config/mixOptions.ts) 定义布局、配色、歌词分项和随机锁定。修改显示名称时保留原有 ID，以兼容已保存的偏好和预设。

## 外观、预设与氛围

- `session.setThemeStrategy(strategy)` 接受 `follow-cover`、`light-paper` 或 `dark-gallery`。排版开关用 `setLayoutVisibility(key, visible)`。
- 保存完整预设用 `session.savePresetAs(name, preferences)`。写回已关联的用户预设用 `session.savePreset(preferences)`。反馈见 `presetNotice` 和 `presetError`。
- 应用完整预设时，[SettingsBody](../src/views/SettingsBody.tsx) 先调用 `session.applyPreset(id)` 应用外观，再将存在的 `preset.mix` 交给 `atmosphere.applyMix`。旧外观预设没有 `mix`。内置搭配用 `atmosphere.applyPreset(mode)`。
- 增加模式时，在 [modes.ts](../src/config/modes.ts) 声明选项，在 [registry.ts](../src/atmosphere/registry.ts) 登记按需导入。按 [studio.ts](../src/atmosphere/studio.ts) 实现同步的 `create(studio)`，返回 `draw(frame)` 和 `dispose()`。初始化失败时宿主回收已登记的画板与 GPU 通道，成功后的释放由渲染器负责。

## 导出 PNG 与录制

[renderCoverCard(input)](../src/export/coverCard.ts) 返回 `Promise<Blob>`，输出 1440 × 1080 PNG。调用方决定下载或写入目录。下面的例子也适用于没有封面的歌曲。

```ts
import { renderCoverCard } from './export/coverCard'
import { COVER_LAYOUT_DEFAULTS } from './export/coverLayout'
import type { MeloPlayerSessionState } from './session/MeloPlayerSession'

export async function exportTitle({ song, theme }: MeloPlayerSessionState) {
  if (!song) throw new Error('请先选歌')
  return renderCoverCard({
    title: song.poster.title,
    cover: null,
    theme,
    grainOpacity: 0,
    layout: { ...COVER_LAYOUT_DEFAULTS, design: 'type' },
  })
}
```

录制入口是 [ObsRecordingFlow](../src/recording/obsRecordingFlow.ts) 的 `start()` 和 `cancel()`。用 `subscribe(listener)` 监听变更，读取 `getSnapshot().phase` 跟踪阶段，回到 `idle` 后读取 `notice`。启动完成不代表成片已经写完。后端契约见 [RecordingBackend](../src/recording/ObsBackend.ts)，实机配置见 [README](../README.md#录制配置)。仅开发模式连接本机 OBS，取消后可能保留部分文件。

## 替换浏览器依赖

[ports.ts](../src/session/ports.ts) 定义适配器接口。必需依赖是 `mediaInspector`、`audioEngine`、`coverAnalyzer`、`reducedMotion`、`lyricsFileReader`。目录列表、歌词侧车、图片读取、封面记忆和外观存储按需注入。参考[会话单测](../src/session/MeloPlayerSession.test.ts) 替换依赖，不需要访问真实音乐目录。
