"""Local inference adapter. The HTTP protocol and file selection live elsewhere."""
import gc
import time


class LineRejected(ValueError):
    """Only fixed codes and numeric timing details may leave the engine."""
    def __init__(self, reason, **numbers):
        super().__init__(reason)
        self.details = {"reason": reason, **numbers}


def repair_collapsed(spans, duration_ms):
    """Fit one or two collapsed units inside one Qwen tick, never a whole pause."""
    tick = 80
    minimum = tick // 2
    i = 0
    while i < len(spans):
        point = spans[i]["startMs"]
        if spans[i]["endMs"] != point:
            i += 1
            continue
        stop = i + 1
        while stop < len(spans) and spans[stop]["startMs"] == spans[stop]["endMs"] == point:
            stop += 1
        before = spans[i - 1] if i else None
        after = spans[stop] if stop < len(spans) else None
        previous_end = before["endMs"] if before else 0
        next_start = after["startMs"] if after else duration_ms
        count = stop - i
        # Use empty space first. If both boundaries touch, take at most half
        # a tick from either neighbour, preserving at least half a tick for it.
        right = min(tick, next_start - point)
        left = min(tick - right, point - previous_end)
        if left + right < tick and after:
            right += min(tick - left - right, minimum,
                         max(0, after["endMs"] - next_start - minimum))
        if left + right < tick and before:
            left += min(tick - left - right, minimum,
                        max(0, previous_end - before["startMs"] - minimum))
        anchored = any(s and s["startMs"] < s["endMs"] and not s.get("estimated")
                       for s in (before, after))
        if not anchored or left + right < count * minimum:
            raise LineRejected("zero_duration", unit=i + 1, startMs=point, endMs=point,
                               previousEndMs=previous_end)
        start, end = point - left, point + right
        if before and start < previous_end:
            before["endMs"] = start
        if after and end > next_start:
            after["startMs"] = end
        for j in range(count):
            spans[i + j].update(startMs=start + (end - start) * j // count,
                                endMs=start + (end - start) * (j + 1) // count,
                                estimated=True)
        i = stop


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
        if not previous_end <= start_ms <= end_ms <= duration_ms:
            reason = ("overlap" if start_ms < previous_end else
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
    repair_collapsed(spans, duration_ms)
    return spans


class Engine:
    revision = "qwen3-fa-47831d0e-v2"

    def __init__(self, root):
        self.model_dir = root / "qwen"
        self.vocals = root / "vocal" / "vocal.onnx"
        self.model = self.separator = None
        self.used = time.monotonic()

    def capabilities(self):
        return dict(version=1, revision=self.revision, maxMs=15000,
                    compatibleRevisions=["qwen3-fa-47831d0e-v1"],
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
