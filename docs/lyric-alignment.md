# 安装本机歌词对齐引擎

播放器默认关闭此功能，无需 Python 即可播放。启用后可复用浏览器已存的逐字时间轴。新生成或精修时，播放器通过本机回环连接按句传递音频片段与原词。推理服务不需要联网，不保存片段和歌词，不提供外部服务器地址选项。

## Windows

首次安装需要 [uv](https://docs.astral.sh/uv/) 和网络。请在项目根目录用 PowerShell 运行以下命令。安装器使用独立的 Python 3.11 和 CPU 依赖，不改系统 Python。

```powershell
.\scripts\Install-Alignment.ps1
```

如需「精修本句拖音」，首次或后续安装时加上 `-WithVocals`。也可用 `-ModelSource` 指定已下载的本地目录，其下应有 `qwen/` 与可选的 `vocal.onnx`。文件须匹配[模型清单](../services/lyric-alignment/models.json)的 SHA-256。模型、解释器和依赖安装在项目的 `.scratch/local/lyric-engine/`，不进入网页构建。请预留数 GB 磁盘空间和运行内存。

每次需要生成时启动服务并保留窗口。

```powershell
.\scripts\Start-Alignment.ps1
```

按[歌曲 → AI 逐字对齐](ui/歌曲-AI逐字对齐.md)完成配对。配对码每次启动更新，浏览器不持久保存。按 Ctrl+C 退出。服务保留单个模型实例，空闲约两分钟释放。卸载时先退出，再删除上述独立目录。浏览器内的结果另行清除。

## 模型和许可

- [Qwen3-ForcedAligner-0.6B](https://huggingface.co/Qwen/Qwen3-ForcedAligner-0.6B) 权重约 1.84 GB，使用 [Qwen3-ASR](https://github.com/QwenLM/Qwen3-ASR) 的强制对齐接口。使用和再分发遵从上游 Apache-2.0 条款。
- 精修另下载 [UVR-MDX-NET-Voc_FT](https://huggingface.co/Politrees/UVR_resources/tree/main/models/MDXNet) 约 67 MB。镜像不代表授予再分发许可，请自行确认权重的使用条件。默认安装不含该权重。

## 对接约束

- 服务仅监听 `127.0.0.1:4198`。允许页面为 `http://localhost:5173`、`http://127.0.0.1:5173` 和 `http://127.0.0.1:4173`。页面来源和 Host 必须匹配，业务请求需携带本次启动的 Bearer 配对码。请仅在受信任的本机环境使用。
- `GET /v1/capabilities` 返回 version、revision、ready、refine 和 maxMs。只有协议 v1 且就绪时才接受配对。
- `POST /v1/align` 接收 multipart 表单。metadata 是 JSON 字符串，包含 requestId（UUID）、text（单句原词）、sampleRate（16000）与 refine（布尔）。pcm 是 0.2 至 15 秒的小端单声道 float32，按整毫秒切片。每次只执行一行。
- 响应包含 requestId、engineRevision、inferenceMs 和 spans。每个范围含 from、to、startMs、endMs。文字使用 UTF-16 索引，时间相对该段音频，全部左闭右开。修改模型或算法时同步更新引擎 revision，修改浏览器切片策略时更新存储键版本。
- 403 表示来源或配对失败，413 表示体积超限，422 表示此句无法处理，429 表示忙，500 表示推理错误。浏览器遇到 422 只跳过该句，遇到 429 重试一次。服务不记录请求内容。
- 422 响应的 reason 表示首个拒绝原因，如 zero_duration（起止相同）、overlap（重叠）、past_end（越界）、word_mismatch（无法匹配原文）。可选的 unit 从 1 开始，startMs、endMs 和 previousEndMs 相对切片起点。浏览器可复制本次任务的诊断日志，lrcMs 为原行时间，clipMs 为实际切片长度。
- 详见[架构决策](adr/0006-optional-local-lyric-alignment.md)和[类型契约](../src/lyrics/alignment/contracts.ts)。

引擎 v2 的 capabilities 增加可选的 compatibleRevisions，允许保留 v1 已通过校验的结果。仅在引擎明确声明兼容时复用旧版本。单句 spans 中可选的 estimated 为 true 表示该单元由零时长修正得到。客户端仍逐项检查时间范围与文字覆盖。
