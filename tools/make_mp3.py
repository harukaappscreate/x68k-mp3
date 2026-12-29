#!/usr/bin/env python3
"""Build deeper.mp3: a playable MP3 that is also a web page.

Layout: ID3v2.3 tag, then MP3 frames.
  PRIV (first frame)  owner "haruka_apps" + the HTML page (emulator WASM,
                      BIOS, CGROM, disk and a snapshot at the start of the
                      title screen, compressed and base85-encoded)
  TIT2 / TPE1 / TALB  title, artist, album
  APIC                jacket picture (the title screen)
  TLEN                track length
The HTML ends with an unterminated comment opener, so every byte after it
(the rest of the tag and all the MP3 audio) sits inside an HTML comment
when the file is renamed to .html. That only works if the bytes after the
opener never contain a comment terminator ("-->" or "--!>"), so the whole
tail is scanned; if a terminator is found, the MP3 is re-encoded with
different encoder settings and scanned again.

The bytes in front of the page are read as text by a browser. If one of
them is "<", which the size of the tag can bring by chance, the browser
takes it for the beginning of an element, and the first line of the page,
which says that it is in UTF-8, gets lost in there: Japanese letters turn
into garbage. So spaces are added until none of them is "<" or "&".

The audio is the emulator's own output, captured by
tools/capture_track.mjs from the title screen through the attract demo.
Nothing is added to it.
"""
import argparse
import json
import struct
import subprocess
import sys
import tempfile
import zlib
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent

# Same alphabet generation as page.js (kept in sync by the tests).
B85 = "".join(chr(c) for c in range(33, 127) if c not in (34, 39, 60, 62, 92))[:85]


def b85encode(data: bytes) -> str:
    out = []
    for i in range(0, len(data), 4):
        chunk = data[i:i + 4]
        v = int.from_bytes(chunk.ljust(4, b"\0"), "big")
        chars = []
        for _ in range(5):
            chars.append(B85[v % 85])
            v //= 85
        out.append("".join(reversed(chars))[:len(chunk) + 1])
    return "".join(out)


def container(wasm, bios, cgrom, disk):
    parts = [wasm, bios, cgrom, disk]
    return b"X68P1" + b"".join(struct.pack("<I", len(p)) for p in parts) + b"".join(parts)


def png_rgba(rgba: bytes, w: int, h: int) -> bytes:
    stride = w * 4
    raw = b"".join(b"\0" + rgba[y * stride:(y + 1) * stride] for y in range(h))
    def chunk(typ, data):
        return (struct.pack(">I", len(data)) + typ + data
                + struct.pack(">I", zlib.crc32(typ + data) & 0xFFFFFFFF))
    ihdr = struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0)
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr)
            + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b""))


def frame(fid: bytes, data: bytes) -> bytes:
    return fid + struct.pack(">I", len(data)) + b"\0\0" + data


def text_frame(fid: bytes, text: str) -> bytes:
    if all(ord(c) < 128 for c in text):
        return frame(fid, b"\0" + text.encode("latin-1") + b"\0")
    return frame(fid, b"\x01\xff\xfe" + text.encode("utf-16-le") + b"\0\0")


def id3_tag(html: bytes, jacket_png: bytes, seconds: float) -> bytes:
    frames = b"".join([
        frame(b"PRIV", b"haruka_apps\0" + html),
        text_frame(b"TIT2", "DEEPER （奥へ、もっと奥へ）"),
        text_frame(b"TPE1", "haruka_apps"),
        text_frame(b"TALB", "DEEPER"),
        frame(b"APIC", b"\0image/png\0\x03\0" + jacket_png),
        text_frame(b"TLEN", str(round(seconds * 1000))),
    ])
    size = len(frames)
    synchsafe = bytes([(size >> 21) & 0x7F, (size >> 14) & 0x7F,
                       (size >> 7) & 0x7F, size & 0x7F])
    return b"ID3\x03\0\0" + synchsafe + frames


def encode_mp3(pcm: Path, rate: int, settings) -> bytes:
    # Into a file, not a pipe: only then ffmpeg can go back and write the first frame,
    # which tells a player the exact length and what the encoder added at both ends
    with tempfile.TemporaryDirectory() as folder:
        out = Path(folder) / "song.mp3"
        subprocess.run(["ffmpeg", "-v", "error", "-f", "s16le", "-ar", str(rate), "-ac", "2",
                        "-i", str(pcm), "-codec:a", "libmp3lame", *settings, "-fflags", "+bitexact",
                        "-id3v2_version", "0", "-f", "mp3", str(out)], check=True)
        return out.read_bytes()


def terminator_at(blob: bytes, start: int) -> int:
    for i in range(start, len(blob) - 2):
        if blob[i:i + 2] == b"--" and (blob[i + 2:i + 3] == b">"
                                        or blob[i + 2:i + 4] == b"!>"):
            return i
    return -1


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--src", required=True, help="dir with bios.bin, cgrom.dat, DEEPER-VOICE.XDF")
    ap.add_argument("--wasm", default=str(ROOT / "out/x68k_wasm.wasm"))
    ap.add_argument("--out-dir", default=str(ROOT / "out"))
    ap.add_argument("--dest", default=str(ROOT / "deeper.mp3"))
    args = ap.parse_args()
    src, out = Path(args.src), Path(args.out_dir)
    meta = json.loads((out / "track.json").read_text())
    jacket_png = png_rgba((out / "jacket.rgba").read_bytes(),
                          meta["jacketWidth"], meta["jacketHeight"])
    (out / "jacket.png").write_bytes(jacket_png)

    static = container(Path(args.wasm).read_bytes(),
                       (src / "bios.bin").read_bytes(),
                       (src / "cgrom.dat").read_bytes(),
                       (src / "DEEPER-VOICE.XDF").read_bytes())
    page = (HERE / "page.js").read_text()
    page = page.replace("__STATIC_B85__", b85encode(zlib.compress(static, 9)))
    page = page.replace("__STATE_B85__",
                        b85encode(zlib.compress((out / "state.bin").read_bytes(), 9)))
    page = page.replace("__JACKET_B85__", b85encode(jacket_png))
    page = page.replace("__TRACK_FRAMES__", str(meta["trackFrames"]))
    page = page.replace("__TRACK_PCM_SHA256__", meta["pcmSha256"])
    for token in ("__STATIC_B85__", "__STATE_B85__", "__JACKET_B85__", "__TRACK_FRAMES__", "__TRACK_PCM_SHA256__"):
        assert token not in page, token
    assert "</scr" + "ipt" not in page
    for spaces in range(100000):
        html = ((HERE / "head.html").read_text()
                + "<script>\n" + page + "\n</script>\n" + " " * spaces + "<!--\n").encode("utf-8")
        tag = id3_tag(html, jacket_png, meta["seconds"])
        if not set(tag[:tag.index(b"<meta")]) & set(b"<&"):
            break
    else:
        sys.exit("no number of spaces keeps < and & out of the first bytes")
    print("spaces added to keep < and & out of the first bytes:", spaces)
    bad = terminator_at(html, 0)
    assert bad < 0, f"comment terminator inside HTML at {bad}"

    comment_start = 10 + 10 + len(b"haruka_apps\0") + len(html) - 5
    settings_list = [
        ["-b:a", "128k"], ["-b:a", "160k"], ["-b:a", "192k"],
        ["-b:a", "112k"], ["-b:a", "96k"], ["-q:a", "2"], ["-q:a", "4"],
        ["-b:a", "128k", "-reservoir", "0"], ["-b:a", "160k", "-reservoir", "0"],
    ]
    for settings in settings_list:
        audio = encode_mp3(out / "track.pcm", meta["sampleRate"], settings)
        blob = tag + audio
        bad = terminator_at(blob, comment_start + 5)
        print("settings", settings, "audio", len(audio), "terminator", bad)
        if bad < 0:
            Path(args.dest).write_bytes(blob)
            Path(str(args.dest).replace(".mp3", ".html")).write_bytes(blob)
            print("wrote", args.dest, len(blob), "bytes; tag", len(tag))
            return
    sys.exit("every encoder setting produced a comment terminator in the tail")


if __name__ == "__main__":
    main()
