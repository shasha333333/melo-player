/**
 * OBS 录制连接配置示例。
 * 复制为同目录的 obsConfig.ts 后填写；obsConfig.ts 已被 Git 忽略。
 */
export const OBS_RECORDING_CONFIG = {
  url: 'ws://127.0.0.1:4455', // obs-websocket 地址
  password: '', // OBS「工具 → WebSocket 服务器设置」中的密码
  sceneName: '场景', // OBS 里用于录制的场景名
} as const