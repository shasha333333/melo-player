# Melo Player

Melo Player is a local-first player that turns a song into a real-time lyric poster. It is built first as a long-lived personal tool, with the option to become a public product later.

## Language

**Melo Player**:
The local-first lyric poster player. The White Album is its built-in showcase, not its fixed identity.
_Avoid_: White Album 页面, 音乐视频生成器, 可视化工具

**歌词海报 (Lyric Poster)**:
A real-time visual composition for one song, combining that song's cover, track information, synced lyric line and motion on a single stage.
_Avoid_: 视频, 幻灯片, 模板

**歌曲 (Song)**:
The single local audio file the user selects, together with the track information, cover art and timed lyrics embedded in it or supplied by the user. A Song is content, never part of a Preset.
_Avoid_: 曲目, 素材包, 项目

**歌词侧车 (Lyric Sidecar)**:
A same-basename `.lrc` file next to a Song's audio file. It is read only when the user selects that Song from an authorized music directory, and only valid timed lyrics are applied or written.
_Avoid_: 歌词备份, 歌词缓存

**授权音乐目录 (Authorized Music Directory)**:
A local folder the user explicitly grants the browser read/write access to, allowing the app to list its audio files and manage same-directory lyric sidecars. The browser may require permission again later.
_Avoid_: 音乐库, 云端目录

**播放队列 (Play Queue)**:
The ordered list of Songs owned by the session. When a Song was chosen from the 授权音乐目录 it contains that directory's top-level supported audio files in natural file-name order; a Song opened through the plain file picker forms a single-song queue. It is shown only in the keyboard-opened queue drawer and drives `↑` / `↓`, row-click and end-of-song advance.
_Avoid_: 歌单, 播放历史, 音乐库

**歌曲名 (Queue Song Name)**:
The display label of a 播放队列 entry, parsed from its file name by the fixed `艺术家 - 歌曲名` rule (falling back to the extension-less stem). It never comes from embedded audio tags.
_Avoid_: 标题标签, 音轨标题

**顺序播放 (Sequential Play)**:
The only reachable 播放队列 play mode in this version: a naturally ended Song advances to and plays the next entry, while the last entry stops at the end. `shuffle` and `repeat-one` are reserved mode names without user-visible behavior, and recording suppresses the automatic advance.
_Avoid_: 自动连播, 循环模式

**预设 (Preset)**:
A reusable appearance configuration for a Lyric Poster, covering its theme, layout and motion. Applying a Preset copies its current values into the poster; later edits to either side stay independent.
_Avoid_: 模板, 皮肤, 主题

**工作外观 (Working Appearance)**:
The editable look of the current Lyric Poster: a copy of a Preset that is auto-saved locally and inherited as the starting look for each newly selected Song. Changes reach a named Preset only through an explicit save.
_Avoid_: 当前主题, 草稿预设

**内置演示 (Showcase)**:
The packaged, audio-less White Album presentation driven by a synchronized demo timeline. It is a visual baseline and a secondary entry from the start screen, never the default screen for a Song.
_Avoid_: 默认海报, 示例模板

**跟随封面 (Follow cover)**:
The default colour strategy: the current cover determines whether the poster uses the light-paper or dark-gallery polarity and tints the stage background.
_Avoid_: 自动主题, 智能配色

**屏幕录制 (Screen Recording)**:
A local MP4 video of the current Lyric Poster. In the current UI the recording button delegates capture and encoding to a locally configured OBS instance over obs-websocket, driven through the same fullscreen, pure-mode, replay-from-zero and locking flow as the built-in recorder; OBS writes the file and reports its path. The Song's own playback audio must be captured by the OBS scene.
_Avoid_: 离线导出, 逐帧渲染, 自动生成视频
