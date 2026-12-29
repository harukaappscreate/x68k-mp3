#!/usr/bin/env python3
"""Structural test of deeper.mp3 with no decoder library: ID3v2.3 frame
walk, then an MPEG audio frame walk (sync, header fields, frame lengths)
that must land exactly on end of file. Run: python3 tools/test_mp3.py"""
import struct
import sys
from pathlib import Path

path = Path(sys.argv[1] if len(sys.argv) > 1 else "deeper.mp3")
buf = path.read_bytes()
assert buf[:3] == b"ID3" and buf[3] == 3, "not ID3v2.3"
tag = 10 + ((buf[6] & 0x7F) << 21 | (buf[7] & 0x7F) << 14
            | (buf[8] & 0x7F) << 7 | buf[9] & 0x7F)
ids, pos = [], 10
while pos + 10 <= tag:
    fid = buf[pos:pos + 4].decode("ascii")
    if not fid.isalnum():
        break
    ids.append(fid)
    pos += 10 + struct.unpack(">I", buf[pos + 4:pos + 8])[0]
first = buf[:buf.index(b"<meta")]
assert b"<" not in first and b"&" not in first, "a browser would lose the first line of the page"
assert ids == ["PRIV", "TIT2", "TPE1", "TALB", "APIC", "TLEN"], ids
assert pos == tag, (pos, tag)

BITRATES = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320]
RATES = [44100, 48000, 32000]
frames = samples = 0
pos = tag
while pos < len(buf):
    assert buf[pos] == 0xFF and buf[pos + 1] & 0xE0 == 0xE0, f"no sync at {pos}"
    version = (buf[pos + 1] >> 3) & 3
    layer = (buf[pos + 1] >> 1) & 3
    assert version == 3 and layer == 1, "not MPEG-1 Layer III"
    bitrate = BITRATES[(buf[pos + 2] >> 4) & 15] * 1000
    rate = RATES[(buf[pos + 2] >> 2) & 3]
    padding = (buf[pos + 2] >> 1) & 1
    assert bitrate and rate == 48000
    length = 144 * bitrate // rate + padding
    pos += length
    frames += 1
    samples += 1152
assert pos == len(buf), (pos, len(buf))
print(f"{path}: {len(buf)} bytes, tag {tag}, {frames} MP3 frames, "
      f"{samples / 48000:.3f} s of frames, walk ends exactly at EOF; no < or & in the first {len(first)} bytes")
