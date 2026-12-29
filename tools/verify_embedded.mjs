#!/usr/bin/env node
/* Verify deeper.mp3 using only what is inside that file:
     - ID3v2.3 structure: PRIV first (the HTML page), then title/artist/
       album, APIC jacket, TLEN; no comment terminator ("-->" / "--!>")
       anywhere after the HTML's unterminated comment opener
     - the jacket in APIC is the picture the page shows before the click,
       and its pixels are the title screen 168 frames after the snapshot
     - running the extracted X68000 with no input for TRACK_FRAMES frames
       and multiplying every sample by VOLUME (exactly 3, as the page
       does when it plays) gives audio whose SHA-256 is the one recorded
       in the page (the audio the MP3 was encoded from), sample for
       sample, with no sample clipping
     - the CSP rule is put into the head by the script (a meta element in
       the body would be ignored), with connect-src 'none' 
     - pressing button A at the title starts the game (the run diverges
       from the attract demo), and Left / Right then steer differently
   Usage: node tools/verify_embedded.mjs [deeper.mp3] [--quick]
   --quick skips the full-track audio run. Exit 0 only if all pass. */
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { createHash } from "node:crypto";
import { inflateSync } from "node:zlib";

const path = process.argv[2] && !process.argv[2].startsWith("--") ? process.argv[2] : "deeper.mp3";
const quick = process.argv.includes("--quick");
const buf = readFileSync(path);
const sha = b => createHash("sha256").update(b).digest("hex");
const checks = {};
const fail = m => { console.log(JSON.stringify({ file: path, bytes: buf.length,
  sha256: sha(buf), checks, error: m }, null, 1)); process.exit(1); };

/* ---- ID3v2.3 ---- */
if (buf.toString("ascii", 0, 3) !== "ID3" || buf[3] !== 3) fail("not ID3v2.3");
const tagSize = ((buf[6] & 0x7f) << 21) | ((buf[7] & 0x7f) << 14) |
                ((buf[8] & 0x7f) << 7) | (buf[9] & 0x7f);
const frames = [];
for (let pos = 10; pos + 10 <= 10 + tagSize;) {
  const id = buf.toString("ascii", pos, pos + 4);
  if (!/^[A-Z0-9]{4}$/.test(id)) break;
  const len = buf.readUInt32BE(pos + 4);
  frames.push({ id, data: buf.subarray(pos + 10, pos + 10 + len) });
  pos += 10 + len;
}
const ids = frames.map(f => f.id).join(",");
if (ids !== "PRIV,TIT2,TPE1,TALB,APIC,TLEN") fail("frame order " + ids);
checks.id3 = `ID3v2.3, tag ${10 + tagSize} bytes, frames ${ids}`;
const priv = frames[0].data;
const ownerEnd = priv.indexOf(0);
if (priv.toString("ascii", 0, ownerEnd) !== "haruka_apps") fail("PRIV owner");
const html = priv.subarray(ownerEnd + 1).toString("utf8");
if (!html.endsWith("<!--\n")) fail("HTML does not end with comment opener");
const commentAt = 10 + 10 + ownerEnd + 1 + Buffer.byteLength(html) - 5;
for (let i = commentAt + 5; i < buf.length - 2; i++)
  if (buf[i] === 0x2d && buf[i + 1] === 0x2d &&
      (buf[i + 2] === 0x3e || (buf[i + 2] === 0x21 && buf[i + 3] === 0x3e)))
    fail("comment terminator in tail at " + i);
const front = buf.subarray(0, buf.indexOf("<meta"));
if (front.includes("<") || front.includes("&")) fail("a < or & in front of the page: a browser would lose its first line");
checks.front = `no < or & in the ${front.length} bytes in front of the page`;
checks.comment = "no --> or --!> anywhere after the comment opener " +
  `(${buf.length - commentAt} tail bytes scanned)`;
if (/https?:\/\/|fetch\s*\(|WebSocket|XMLHttpRequest/.test(html))
  fail("outside reference in page");
/* A meta element in the page is in the body, where browsers ignore this
   rule: the script has to put it into the head (as in x68k-png). */
if (html.includes('<meta http-equiv="Content-Security-Policy"'))
  fail("CSP meta element in body (ignored by browsers)");
if (!html.includes("document.head.append(rule)") || !html.includes("connect-src 'none'"))
  fail("script does not put CSP with connect-src none into the head");
checks.page = "no outside address/reference; CSP put into the head by the script, connect-src 'none'";
const apic = frames[4].data;
const apicHead = Buffer.from("\0image/png\0\x03\0", "latin1");
if (!apic.subarray(0, apicHead.length).equals(apicHead)) fail("APIC header");
const jacketPng = apic.subarray(apicHead.length);

/* ---- extract the page payloads ---- */
const s0 = html.indexOf("<script>") + 8, s1 = html.lastIndexOf("</scr" + "ipt>");
const script = html.slice(s0, s1);
const sandbox = { console, TextEncoder, TextDecoder, Blob, URL, setTimeout,
  DecompressionStream, CompressionStream,
  document: { currentScript: { textContent: script },
              createElement: () => ({}),
              head: { appended: [], append(el) { this.appended.push(el); } },
              getElementById: () => null, body: { childNodes: [] } } };
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(script, sandbox);
const api = sandbox.__x68mp3;
if (!api) fail("page script did not expose its test API");
const headRules = sandbox.document.head.appended;
if (headRules.length !== 1 || headRules[0].httpEquiv !== "Content-Security-Policy" ||
    !headRules[0].content.includes("connect-src 'none'") ||
    !headRules[0].content.includes("default-src 'none'"))
  fail("running the page script did not put the CSP rule into the head");
checks.cspHead = "running the page script appends one CSP meta to document.head: " +
  headRules[0].content;
if (api.VOLUME !== 3) fail("page VOLUME is not exactly 3: " + api.VOLUME);
const parts = api.parseContainer(api.inflateZlib(api.b85decode(api.STATIC_B85)));
const state = api.inflateZlib(api.b85decode(api.STATE_B85));
if (!Buffer.from(api.b85decode(api.JACKET_B85)).equals(jacketPng))
  fail("page jacket != APIC jacket");
checks.jacket = `APIC jacket == picture shown before the click (${jacketPng.length} bytes PNG)`;

async function boot() {
  const { instance } = await WebAssembly.instantiate(parts.wasm, {});
  const core = api.adaptCore(instance.exports);
  const pass = d => { const p = core.alloc(Math.max(1, d.length));
    new Uint8Array(core.memory.buffer).set(d, p); return [p, d.length]; };
  const args = [];
  for (const n of ["bios", "cgrom", "disk"]) args.push(...pass(parts[n]));
  args.push(...pass(state));
  core.init(...args);
  return core;
}
const fbOf = core => { const w = core.fb_w(), h = core.fb_h();
  return { w, h, rgba: Buffer.from(new Uint8Array(core.memory.buffer)
    .slice(core.fb_ptr(), core.fb_ptr() + w * h * 4)) }; };
const snapHash = core => { const p = core.snapshot_ptr();
  return sha(new Uint8Array(core.memory.buffer).slice(p, p + core.snapshot_len())); };

/* jacket pixels == title screen at snapshot + 168 frames (cold-boot 600) */
{
  const core = await boot();
  for (let i = 0; i < 168; i++) core.run_frame();
  const { w, h, rgba } = fbOf(core);
  /* decode our jacket PNG (8-bit RGBA, filter bytes may vary) */
  let pos = 8, idat = [];
  while (pos < jacketPng.length) { const len = jacketPng.readUInt32BE(pos);
    const type = jacketPng.toString("ascii", pos + 4, pos + 8);
    if (type === "IDAT") idat.push(jacketPng.subarray(pos + 8, pos + 8 + len));
    pos += 12 + len; }
  const raw = inflateSync(Buffer.concat(idat));
  const stride = w * 4, pixels = Buffer.alloc(stride * h);
  for (let y = 0, p = 0; y < h; y++) { const f = raw[p++];
    const line = raw.subarray(p, p + stride); p += stride;
    const out = pixels.subarray(y * stride, (y + 1) * stride);
    const prev = y ? pixels.subarray((y - 1) * stride, y * stride) : null;
    for (let i = 0; i < stride; i++) { const a = i >= 4 ? out[i - 4] : 0,
      b = prev ? prev[i] : 0, c = prev && i >= 4 ? prev[i - 4] : 0;
      let v = line[i];
      if (f === 1) v += a; else if (f === 2) v += b;
      else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const pp = a + b - c, pa = Math.abs(pp - a),
        pb = Math.abs(pp - b), pc = Math.abs(pp - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      out[i] = v & 255; } }
  if (!pixels.equals(rgba)) fail("jacket pixels != title screen");
  checks.jacketPixels = `jacket pixels == title screen (${w}x${h}), every pixel`;
}

/* full track: no input, audio identical to what the MP3 was made from */
if (!quick) {
  const core = await boot();
  const hash = createHash("sha256");
  let samples = 0, peakRaw = 0, peakScaled = 0, clipped = 0;
  for (let i = 0; i < api.TRACK_FRAMES; i++) {
    core.run_frame();
    const len = core.audio_len();
    const raw = new Int16Array(core.memory.buffer, core.audio_ptr(), len);
    const scaled = new Int16Array(len);
    for (let j = 0; j < len; j++) {
      const v = raw[j] * api.VOLUME;
      if (Math.abs(raw[j]) > peakRaw) peakRaw = Math.abs(raw[j]);
      if (v > 32767 || v < -32768) clipped++;
      scaled[j] = Math.max(-32768, Math.min(32767, v));
      if (Math.abs(scaled[j]) > peakScaled) peakScaled = Math.abs(scaled[j]);
    }
    hash.update(Buffer.from(scaled.buffer));
    samples += len / 2;
  }
  if (clipped) fail(clipped + " samples clip at VOLUME=" + api.VOLUME);
  const digest = hash.digest("hex");
  if (digest !== api.TRACK_PCM_SHA256)
    fail(`track audio hash ${digest} != recorded ${api.TRACK_PCM_SHA256}`);
  checks.track = `${api.TRACK_FRAMES} frames, ${samples} stereo samples ` +
    `(${(samples / core.audio_rate()).toFixed(3)} s at ${core.audio_rate()} Hz), ` +
    `every sample x${api.VOLUME} (peak ${peakRaw} -> ${peakScaled}, ` +
    `${clipped} clipped), ` +
    "audio SHA-256 matches the recorded pre-MP3 audio exactly";
}

/* button A at the title starts the game; arrows then steer */
async function runWith(pressAt, holdBits, holdFrom, total) {
  const core = await boot();
  for (let i = 1; i <= total; i++) {
    if (i === pressAt) core.joy(0x20);
    if (i === pressAt + 15) core.joy(0);
    if (i === holdFrom) core.joy(holdBits);
    core.run_frame();
  }
  return snapHash(core);
}
const demo = await runWith(-100, 0, -100, 1500);
const started = await runWith(200, 0, -100, 1500);
const left = await runWith(200, 0x04, 600, 1500);
const right = await runWith(200, 0x08, 600, 1500);
if (started === demo) fail("button A at title did not start the game");
if (left === started || right === started || left === right)
  fail("arrows do not steer after starting");
checks.input = "button A at the title starts the game (diverges from demo); " +
  "Left and Right held in the stage give different states";

console.log(JSON.stringify({ file: path, bytes: buf.length, sha256: sha(buf),
  trackFrames: api.TRACK_FRAMES, checks }, null, 1));
