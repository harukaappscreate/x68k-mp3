# What was checked, and what was not

Checked on 2026-12-30, by programs in Node.js, Python, ffmpeg and Chrome for Linux, and by the author by hand in QuickTime Player and Safari on a Mac: see the end.

`deeper.mp3` = `deeper.html`: 3,923,239 bytes, SHA-256 `c43066ea03bf1c11f1b63c73eec2a8c6f35c6eed037a07a972bb15d1cac67e7b`

## Checked

| What | How | Result |
|---|---|---|
| The song is what the X68000 performs | `node tools/verify_embedded.mjs deeper.mp3` takes the emulator, the disk and the state out of the MP3, runs them for 11,609 frames without input, and makes every sample three times louder, as the page does | The 9,287,200 stereo samples (193.483 seconds) have the SHA-256 `59683260beeeb5c7ebb0122c3331c145636bf9d8785265f5b556c50b9c4099f4`, which is the sound that was encoded. The largest is 25,671 of 32,767, none is cut off |
| The MP3 is that song | Decoded with ffmpeg and compared with the sound before the encoding | The same length to the sample, no shift, correlation 0.995. MP3 loses a little: what is lost is 19 dB below the song |
| The structure of the file | `tools/test_mp3.py` walks through the tag and all frames of the MP3 | Tag 826,663 bytes with PRIV, TIT2, TPE1, TALB, APIC, TLEN; 8,064 frames; it ends exactly at the end of the file |
| As a song | ffmpeg; Chrome for Linux in an audio element, from a local server | Title, artist, album and jacket are read. 3:13.48 in both. In Chrome, it plays, jumps to 2:11, and plays to the end |
| How loud it is | ffmpeg, EBU R128 | -14.7 LUFS, true peak -1.9 dBFS |
| The voice in the MP3 | The parts from 0:01.8 to 0:03.5 and from 2:11.7 to 2:13.3 went to three speech recognizers | ReazonSpeech writes 「奥へもっと奥へ」 and 「脱出してください」. SenseVoice writes 「おかもっとおか」 and 「発手してください」. Whisper small gets neither |
| The jacket | `tools/verify_embedded.mjs` | The picture in the tag, the one that the page shows first, and the title of the game after 168 frames are the same in every dot |
| The disk in the song is the public one | `tools/extract_disk.py deeper.mp3`, which runs nothing in it | `DEEPER-VOICE.XDF` of [pyxel-x68k](https://github.com/harukaappscreate/pyxel-x68k), the same SHA-256. The start program and the font are the same as there, too, and the emulator is `out/x68k_wasm.wasm`, the one of [x68k-png](https://github.com/harukaappscreate/x68k-png) |
| In a real browser, opened as a file | Chrome for Linux, `file://…/deeper.html`, by a test program (Puppeteer) | Ready after 0.5 seconds, the jacket first and no sound, no strange letters. After the click, the first 32.9 seconds (left channel) are the sound that was encoded, every sample with a difference of at most 1 of 32,768. Then the slow computer left a piece out. The page draws 59 times in a second. The sound had 1 or 2 short gaps in 33 seconds |
| Playing | In the same Chrome, Z at the title | The game starts. `tools/verify_embedded.mjs`: the arrows steer |
| No connections | In the same Chrome, a fetch, a picture and a WebSocket to an outside address were tried from inside the page | All three were refused. The page asked for nothing but itself |
| Nothing of the song appears on the page | `tools/make_mp3.py` and `tools/verify_embedded.mjs` look for `-->` and `--!>` behind the page | There is none in 3.1 MB |
| The page of the project | Chrome for Linux, at the width of a desktop and of a phone, in English and Japanese | The song can be played there. The button changes `.mp3` to `.html`, and the X68000 appears. Nothing is wider than the screen |

## Mistakes that were found in the first version

- **Japanese letters came out as garbage in Chrome.** A browser reads the bytes in front of the page as text. One of them, a part of the size of the tag, happened to be `<` followed by a letter, so the browser took it for the beginning of an element, and the first line of the page, which says that it is in UTF-8, got lost in there. `tools/make_mp3.py` now adds spaces until there is no `<` and no `&` in those bytes, and both test tools look for it.
- The MP3 had no first frame with its exact length, because ffmpeg wrote it into a pipe. So it began 1,376 samples too long. Now it has the length of the song.

## Not checked

- Other music players than QuickTime Player: Music on a Mac, VLC, a phone. The tag is large. One that cannot read it may refuse the file or show no title.
- This file by hand in Chrome. Firefox and Edge have not opened it at all.
- Phones, and renaming the file there. Renaming on Windows.
- The touch pad and a gamepad.
- Whether an app or a service really loses what is inside when it edits or converts the song: that is expected, but was not tried.
- A real X68000: nothing here was compared with one.

## Checked by hand (author)

| Date (Japan) | Program | What happened |
|---|---|---|
| 2026-12-30, 07:12 | QuickTime Player on a Mac, `deeper.mp3` | it played, and showed the title and the jacket |
| 2026-12-30, 07:12 | Safari on a Mac, `deeper.html` opened as a file | the game ran |
