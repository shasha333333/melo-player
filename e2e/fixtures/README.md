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

# Embedded cover fixtures (two 128×128 solid-colour PNGs generated locally):
#   light-cover.png = rgb(235, 220, 190)
#   dark-cover.png  = rgb(30, 45, 70)
ffmpeg -f lavfi -i "sine=frequency=440:sample_rate=44100:duration=1.2" \
  -i light-cover.png -map 0:a -map 1:v -af "volume=0.08" \
  -c:a libmp3lame -q:a 9 -id3v2_version 3 -c:v copy -disposition:v attached_pic \
  -metadata title="Mosaic Morning" -metadata artist="Fixture Artisan" \
  -metadata album="Synthetic Skies" -metadata date="2026" \
  -metadata:s:v title="Album cover" -metadata:s:v comment="Cover (front)" \
  light-cover-song.mp3

ffmpeg -f lavfi -i "sine=frequency=392:sample_rate=44100:duration=1.2" \
  -i dark-cover.png -map 0:a -map 1:v -af "volume=0.06" \
  -c:a libmp3lame -q:a 9 -id3v2_version 3 -c:v copy -disposition:v attached_pic \
  -metadata title="Midnight Study" -metadata artist="Fixture Artisan" \
  -metadata album="Synthetic Skies" -metadata date="2026" \
  -metadata:s:v title="Album cover" -metadata:s:v comment="Cover (front)" \
  dark-cover-song.mp3

# Embedded timed lyrics (Vorbis comment LYRICS carrying original LRC text):
LYRICS=$'[ti:Synthetic Timed Lyrics]\n[ar:Fixture Artisan]\n[00:00.40]First synthetic line\n[00:01.80]Second synthetic line\n[00:03.20]Third synthetic line\n[00:04.60]Fourth synthetic line'
ffmpeg -f lavfi -i "sine=frequency=330:sample_rate=44100:duration=5.5" \
  -af "volume=0.06" -c:a flac -compression_level 12 \
  -metadata title="Timed Lyrics Tone" -metadata artist="Fixture Artisan" \
  -metadata album="Synthetic Skies" -metadata date="2026" \
  -metadata LYRICS="$LYRICS" timed-lyrics.flac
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
- `light-cover-song.mp3`: a short tagged sine tone with an embedded 128×128
  solid PNG cover, average RGB `(235, 220, 190)` / Rec.601 luminance ≈ `0.867`.
  Drives the follow-cover light-paper polarity and tint assertions.
- `dark-cover-song.mp3`: a short tagged sine tone with an embedded 128×128
  solid PNG cover, average RGB `(30, 45, 70)` / Rec.601 luminance ≈ `0.170`.
  Drives the follow-cover dark-gallery polarity, derived background and dark
  shadow-token assertions.
- `timed-lyrics.flac`: a 5.5 second tagged sine tone with four original timed
  lyric lines embedded in a Vorbis `LYRICS` comment (at 0.40, 1.80, 3.20 and
  4.60 seconds). Drives the real-browser lyric switching, pause-freeze and
  end-hold assertions.
