import OBSWebSocket from 'obs-websocket-js'

export interface RecordingBackend {
  preflight(): Promise<void> // 失败直接 throw,message 给用户看
  start(fileName: string): Promise<void> // OBS 真正开始录制后才 resolve
  stop(): Promise<{ outputPath?: string }>
  cancel(): Promise<{ outputPath?: string }> // OBS 无法丢弃,返回残留文件路径
  dispose(): void
}

const FILENAME_PARAMETER = { parameterCategory: 'Output', parameterName: 'FilenameFormatting' }

export class ObsBackend implements RecordingBackend {
  private obs = new OBSWebSocket()
  constructor(private cfg: { url: string; password: string; sceneName: string } | undefined) {}

  private get config() {
    if (!this.cfg) {
      throw new Error('请在本机配置 src/recording/obsConfig.ts，并用 npm run dev 启动录制。')
    }
    return this.cfg
  }

  async preflight() {
    const { url, password, sceneName } = this.config
    await this.obs.connect(url, password)
    const st = await this.obs.call('GetRecordStatus')
    if (st.outputActive) throw new Error('OBS 正在录制,请先停止')
    const { scenes } = await this.obs.call('GetSceneList')
    if (!scenes.some((s) => s.sceneName === sceneName))
      throw new Error(`OBS 里没有场景「${sceneName}」`)
  }

  async start(fileName: string) {
    await this.obs.call('SetCurrentProgramScene', { sceneName: this.config.sceneName })

    const { parameterValue: previous } = await this.obs.call(
      'GetProfileParameter',
      FILENAME_PARAMETER,
    )
    await this.obs.call('SetProfileParameter', {
      ...FILENAME_PARAMETER,
      parameterValue: fileName,
    })
    try {
      await this.startRecordAndWait()
    } finally {
      // 文件名在开录时已确定,立即还原,避免影响 OBS 的其他录制
      await this.obs
        .call('SetProfileParameter', { ...FILENAME_PARAMETER, parameterValue: previous })
        .catch(() => {})
    }
  }

  private startRecordAndWait(): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        off()
        reject(new Error('OBS 启动录制超时'))
      }, 5000)
      const on = (e: { outputState: string }) => {
        if (e.outputState === 'OBS_WEBSOCKET_OUTPUT_STARTED') {
          off()
          resolve()
        }
      }
      const off = () => {
        clearTimeout(timer)
        this.obs.off('RecordStateChanged', on)
      }
      this.obs.on('RecordStateChanged', on) // 先监听,再 StartRecord
      this.obs.call('StartRecord').catch((err) => {
        off()
        reject(err)
      })
    })
  }

  async stop() {
    // The playback clock can reach ended before the last samples reach OBS.
    // Keep the final poster frame visible while the capture buffer drains.
    await new Promise(resolve => setTimeout(resolve, 300))
    return this.stopRecording()
  }

  private async stopRecording() {
    const { outputPath } = await this.obs.call('StopRecord')
    // StopRecord 的响应会早于 OBS 真正结束输出/释放 outputActive；
    // 等 GetRecordStatus 确认停止，避免紧接着再点录制时误报「OBS 正在录制」。
    await this.waitUntilStopped()
    return { outputPath }
  }

  private async waitUntilStopped(): Promise<void> {
    const deadline = Date.now() + 10_000
    while (Date.now() < deadline) {
      const status = await this.obs.call('GetRecordStatus')
      if (!status.outputActive) {
        return
      }
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
    throw new Error('OBS 停止录制超时，请检查 OBS 是否仍在录制')
  }

  cancel() {
    return this.stopRecording()
  } // UI 提示:「已停止,残留文件:{outputPath},需手动删除」

  dispose() {
    void this.obs.disconnect().catch(() => {})
  }
}
