# Synthetic audio fixtures

These files are original synthetic test fixtures for Melo Player. They contain no
third-party music, lyrics, or artwork.

Generated locally with ffmpeg (libmp3lame):

```text
ffmpeg -f lavfi -i "sine=frequency=440:sample_rate=44100:duration=1.2" \
  -af "volume=0.08" -c:a libmp3lame -q:a 9 -id3v2_version 3 \
  -metadata title="Synthetic Dawn" -metadata artist="Test Artist" \
  -metadata album="Synthetic Album" -metadata date="2026" \
  -metadata track="1" synthetic-dawn.mp3

ffmpeg -f lavfi -i "sine=frequency=330:sample_rate=44100:duration=0.6" \
  -af "volume=0.05" -c:a libmp3lame -q:a 9 -write_id3v1 0 \
  -id3v2_version 0 -map_metadata -1 untagged-tone.mp3

ffmpeg -f lavfi -i "sine=frequency=523.25:sample_rate=44100:duration=1.0" \
  -af "volume=0.08" -c:a flac -compression_level 12 \
  -metadata title="Synthetic Dawn" -metadata artist="Test Artist" \
  -metadata album="Synthetic Album" -metadata date="2026" \
  -metadata track="1" synthetic-dawn.flac

ffmpeg -f lavfi -i "sine=frequency=392:sample_rate=44100:duration=3.6" \
  -af "volume=0.06" -c:a libmp3lame -q:a 9 -id3v2_version 3 \
  -metadata title="Long Synthetic Tone" -metadata artist="Test Artist" \
  long-tone.mp3
```

- `synthetic-dawn.mp3`: a short sine tone tagged with title, artist, album, year
  and track number.
- `synthetic-dawn.flac`: the same tagged metadata in a lossless FLAC container,
  using a different synthetic tone.
- `long-tone.mp3`: a 3.6 second tagged tone used to observe real playback,
  pause, resume, and elapsed-time progress in the browser.
- `untagged-tone.mp3`: a short sine tone with no embedded tags; tests filename
  fallback.
- `truncated-dawn.mp3`: the first half of `synthetic-dawn.mp3` (2,818 of 5,637
  bytes). Its ID3 headers still parse, but the audio stream is damaged; tests
  that header-readable files are not accepted without a decodable payload.
- `corrupt.mp3`: deliberately plain text with an audio extension; tests rejected
  input.
