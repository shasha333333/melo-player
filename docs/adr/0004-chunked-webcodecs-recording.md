# Chunked WebCodecs recording instead of MediaRecorder

The one-click Lyric Poster recording must not keep the whole 4K video in memory: Chrome's `MediaRecorder` MP4 path buffered the complete recording, and at 3840×2160/60 its encoder fell behind and hit out-of-memory after a few seconds. We therefore replace ADR-0003's `MediaRecorder` choice with `getDisplayMedia` for the screen stream, WebCodecs `VideoEncoder` (H.264 High, 4K target) and `AudioEncoder` (AAC) for encoding, and `mp4-muxer` to write a fragmented MP4 directly to an OPFS temp file in 64 KiB batches while recording; when the Song ends, the OPFS `File` is downloaded through a Blob URL. The target specification stays 3840×2160, 16:9, 60 fps, H.264 + AAC, with no automatic fallback; frames are dropped only when the encoder queue is above its small backpressure cap (8), and capability is probed asynchronously before the share prompt (WebCodecs config support, `MediaStreamTrackProcessor`, OPFS).

## Considered Options

- **MediaRecorder (ADR-0003)**: simplest to wire and originally chosen, but the MP4 muxer kept the whole recording in memory and could not sustain 4K60 on the tested machine, producing out-of-memory after a few seconds. Dropped.
- **Deterministic in-app renderer**: could give fixed specifications and avoid interruptions but duplicates the whole visual system; still rejected.

## Consequences

- Latest desktop Chrome/Edge is required not just for `getDisplayMedia` but also for WebCodecs H.264 + AAC encoding, `MediaStreamTrackProcessor` and OPFS. Other browsers fail the capability probe up front with the same Chinese OBS/lower-spec advice.
- Memory stays bounded by the encoder queues and muxer batch buffers rather than growing with duration; the trade-off is more moving parts (OPFS temp file `melo-recording-temp.mp4`, fragmented MP4, explicit video-chunk durations because Chrome chunks omit `duration`, and audio timestamps normalized from the `performance.now()` epoch to the recording start).
- Cancellation/abort discards the OPFS writable and stops all tracks/encoders; only a natural end calls `muxer.finalize()`, closes the writable, reads the OPFS file back and downloads it. The final file still has no song content written to persistent app storage beyond the temporary OPFS recording file.
- 4K60 remains a capture target, not a guaranteed frame rate; actual throughput is hardware/load dependent. Prototype measurements were about 38–48 fps in this environment, well above the MediaRecorder path but still short of 60.
