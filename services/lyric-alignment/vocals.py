"""Optional UVR MDX-Net Voc_FT processing of one bounded mono clip."""
import numpy as np
import onnxruntime as ort
import torch
from scipy.signal import resample_poly, find_peaks


def create_separator(path):
    options = ort.SessionOptions()
    options.intra_op_num_threads = 3
    return ort.InferenceSession(str(path), options, providers=["CPUExecutionProvider"])


def separate(session, samples):
    audio = resample_poly(samples, 441, 160)
    fft, hop, pad = 7680, 1024, 16384
    size = hop * 255
    step = size - 2 * pad
    window = torch.hann_window(fft)
    source = torch.from_numpy(np.pad(audio, (pad, size)))
    output = []
    for i in range(0, len(audio), step):
        spectrum = torch.stft(source[i:i + size], fft, hop, window=window, return_complex=True)
        # Model input is stereo real/imaginary components at 44.1 kHz.
        data = torch.stack([spectrum.real, spectrum.imag] * 2)[None, :, :3072, :].contiguous().numpy()
        data[:, :, :3] = 0
        y = session.run(None, {session.get_inputs()[0].name: data})[0][0]
        vocal = torch.from_numpy(((y[0] + y[2]) + 1j * (y[1] + y[3])) * (1.021 / 2))
        padded = torch.nn.functional.pad(vocal, (0, 0, 0, fft // 2 + 1 - 3072))
        chunk = torch.istft(padded, fft, hop, window=window)
        output.append(chunk[pad:-pad].numpy())
    return resample_poly(np.concatenate(output)[:len(audio)], 160, 441)[:len(samples)]


def sustain(samples, items):
    """Extend only contiguous voiced tails. Stop after a 90 ms break or at the next onset."""
    frames = np.lib.stride_tricks.sliding_window_view(np.pad(samples, (320, 320)), 640)[::160]
    rms = np.sqrt((frames ** 2).mean(1))
    threshold = max(1e-4, np.percentile(rms, 92) * .075)
    pitch = np.zeros(len(frames))
    for i, frame in enumerate(frames):
        if rms[i] <= threshold:
            continue
        ac = np.correlate(frame, frame, "full")[639:]
        peaks = find_peaks(ac[18:230], height=ac[0] * .38)[0] + 18
        if len(peaks):
            pitch[i] = 16000 / peaks[np.argmax(ac[peaks])]
    for i, (_, start, end) in enumerate(items):
        limit = items[i + 1][1] if i + 1 < len(items) else len(samples) / 16000
        last, previous = 0, 0
        for j in range(int(start * 100), min(len(pitch), int(limit * 100))):
            if j > end * 100 and (not previous or j - last > 9):
                break
            if pitch[j] and (not previous or .72 < pitch[j] / previous < 1.4 or j < end * 100):
                previous, last = pitch[j], j
        if last / 100 > end + .05:
            items[i][2] = min(limit, (last + 1) / 100)
