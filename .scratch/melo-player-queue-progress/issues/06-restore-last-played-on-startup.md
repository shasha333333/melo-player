# 06: 启动时恢复上次播放

**What to build:** 用户再次打开播放器时，若存在上次播放记录且上次使用的授权音乐文件夹仍然可用，自动恢复上次播放的歌曲并直接进入播放器主界面；否则保留现有启动页，恢复失败不影响正常启动流程。

**Blocked by:** 04: 授权音乐目录成为队列 + 手动切歌

**Status:** accepted

- [x] 启动时检查是否存在上次播放记录，并检查上次使用的授权音乐文件夹是否仍然可用（仅使用现有已授予的权限，不绕过浏览器权限机制）。
- [x] 存在有效的上次播放记录且音乐文件夹授权有效时：自动恢复上次播放的歌曲，进入播放器主界面，不显示现有启动页。
- [x] 没有上次播放记录时保留现有启动页。
- [x] 找不到上次播放的音频文件时保留现有启动页。
- [x] 没有已授权或不可用的音乐文件夹（未授权 / 权限需重新授权）时保留现有启动页。
- [x] 恢复失败不会导致播放器卡在启动状态；现有手动导入与启动流程保持不变。
- [x] 优先复用现有 IndexedDB 授权目录与本地持久化机制，不额外引入新的持久化方案；不自动播放、不自动恢复播放进度。
- [x] 验证按风险选择最小充分验证，优先复用现有持久化、目录授权与启动流程测试，不要求新增完整测试矩阵。

## Comments

- 2026-12-23 实现：新增与现有 appearance 存储同模式的本地 `BrowserLastPlayedStorage`（保存当前目录歌曲的 `{schemaVersion:1, fileName}`；单文件选择时清除；不保存播放进度）；启动时先读取记录，既有 IndexedDB 授权目录 `restore()` 返回 `ready` 才继续；通过 `BrowserAudioDirectory.getAudioFile(fileName)` 复用现有权限检查与 `getFileHandle` 查找音频，找到后走现有 `session.selectAudioFile(file, 'directory')` 流程（默认 ready / 0 秒、不自动播放）并隐藏启动页；无记录、无目录、权限需重新授权、文件缺失或任何恢复错误都会在 finally 结束检查并进入现有启动页。手动导入流程与权限重授权 UI 未改动。
- 验证：`tsc --noEmit` 通过；`vitest run src/storage/BrowserLastPlayedStorage.test.ts src/media/BrowserAudioDirectory.test.ts` 6/6 通过；Playwright 定向回归 `app-shell.spec.ts`、`lyrics-sidecar.spec.ts`、`select-local-song.spec.ts`、`presets.spec.ts`、`accessibility-offline.spec.ts` 共 11/11 通过（覆盖成功自动恢复、无记录/文件缺失/目录权限失效回退启动页、手动导入与既有启动流程）。未跑全量测试、未新增完整测试矩阵。
