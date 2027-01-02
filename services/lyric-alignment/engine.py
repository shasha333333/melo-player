"""Local inference adapter. The HTTP protocol and file selection live elsewhere."""
import gc
import time


class LineRejected(ValueError):
    """Only fixed codes and numeric timing details may leave the engine."""
    def __init__(self, reason, **numbers):
        super().__init__(reason)
        self.details = {"reason": reason, **numbers}


def map_words(text, items, duration_ms):
    """Map sequential matching words back to JS UTF-16 positions without guessing."""
    cursor = previous_end = 0
    spans = []
    for index, (word, start, end) in enumerate(items, 1):
        pos = text.find(word, cursor)
        if not word or pos < 0 or any(c.isalnum() for c in text[cursor:pos]):
            raise LineRejected("word_mismatch", unit=index)
        cursor = pos + len(word)
        start_ms, end_ms = round(start * 1000), round(end * 1000)
        # The final Qwen timestamp is quantized to 80 ms.
        if cursor == len(text) and end_ms <= duration_ms + 80:
            end_ms = min(end_ms, duration_ms)
        if not previous_end <= start_ms < end_ms <= duration_ms:
            reason = ("overlap" if start_ms < previous_end else
                      "zero_duration" if end_ms == start_ms else
                      "reversed" if end_ms < start_ms else "past_end")
            raise LineRejected(reason, unit=index, startMs=start_ms, endMs=end_ms,
                               previousEndMs=previous_end)
        previous_end = end_ms
        spans.append({
            "from": len(text[:pos].encode("utf-16-le")) // 2,
            "to": len(text[:cursor].encode("utf-16-le")) // 2,
            "startMs": start_ms, "endMs": end_ms,
        })
    if not spans or any(c.isalnum() for c in text[cursor:]):
        raise LineRejected("incomplete", unit=len(spans) + 1)
    return spans


class Engine:
    revision = "qwen3-fa-47831d0e-v1"

    def __init__(self, root):
        self.model_dir = root / "qwen"
        self.vocals = root / "vocal" / "vocal.onnx"
        self.model = self.separator = None
        self.used = time.monotonic()

    def capabilities(self):
        return dict(version=1, revision=self.revision, maxMs=15000,
                    ready=(self.model_dir / "model.safetensors").is_file(),
                    refine=self.vocals.is_file())

    def release_idle(self):
        if self.model is not None and time.monotonic() - self.used >= 120:
            self.model = self.separator = None
            gc.collect()

    def align(self, text, pcm, refine):
        import numpy as np
        import torch
        from qwen_asr import Qwen3ForcedAligner

        x = np.frombuffer(pcm, dtype="<f4").copy()
        if not np.isfinite(x).all() or np.max(np.abs(x)) < 1e-5:
            raise LineRejected("invalid_audio")
        if self.model is None:
            torch.set_num_threads(4)
            self.model = Qwen3ForcedAligner.from_pretrained(
                str(self.model_dir), dtype=torch.float32, device_map="cpu",
            )
        try:
            with torch.inference_mode():
                if refine:
                    from vocals import create_separator, separate, sustain
                    if self.separator is None:
                        self.separator = create_separator(self.vocals)
                    x = separate(self.separator, x)
                result = self.model.align(audio=(x, 16000), text=text, language="Chinese")[0]
                items = [[a.text, a.start_time, a.end_time] for a in result]
                if refine:
                    sustain(x, items)
                return map_words(text, items, len(pcm) // 64)
        finally:
            self.used = time.monotonic()
