# Real-time lyric poster, not an offline video renderer

Melo Player is a real-time, interactive Lyric Poster player for the browser. Offline frame-accurate video export (Remotion, headless-browser rendering, MP4 or frame sequences) is deliberately outside the current scope even though the original prototype mentions it; the prototype's external-clock hook is not a product requirement.

This focuses the engineering baseline on live playback, lyric synchronisation and reusable Presets. The trade-off is that users cannot render videos yet, and the architecture makes no promise of deterministic frame-by-frame export. Export may be reconsidered later as a separate feature.
