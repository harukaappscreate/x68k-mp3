#!/usr/bin/env node
/* Capture the track: cold-boot DEEPER, snapshot just before the title
   picture/song starts (frame 432; the song's first samples are in frame
   433 and the title picture in frame 434), take the jacket picture at
   cold-boot frame 600, then re-boot from the snapshot alone and record
   every audio sample with no input until the title screen comes back.
   Samples are multiplied by exactly VOLUME (3), the same factor the page
   applies when it plays, so the pre-MP3 audio and the page sound match
   sample for sample. Peak and clipping are recorded in track.json.
   (the attract demo, including the end screen, is over). The frame on
   which the title returns is not part of the track.
   Usage: node tools/capture_track.mjs <wasm> <srcDir> <outDir>
   srcDir holds bios.bin, cgrom.dat, DEEPER-VOICE.XDF (from pyxel-x68k). */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
const [wasmPath, srcDir, outDir] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const wasm = readFileSync(wasmPath);
const sha = b => createHash("sha256").update(b).digest("hex");
async function boot(state = new Uint8Array(0)) {
  const { instance } = await WebAssembly.instantiate(wasm, {});
  const x = instance.exports;
  const put = d => { const p = x.alloc(Math.max(1, d.length));
    new Uint8Array(x.memory.buffer).set(d, p); return [p, d.length]; };
  const a = [];
  for (const f of ["bios.bin", "cgrom.dat", "DEEPER-VOICE.XDF"])
    a.push(...put(readFileSync(`${srcDir}/${f}`)));
  a.push(...put(state));
  if (x.init(...a) !== 0) throw new Error("init failed");
  return x;
}
const fbOf = x => { const w = x.fb_w(), h = x.fb_h();
  return { w, h, rgba: new Uint8Array(x.memory.buffer).slice(x.fb_ptr(), x.fb_ptr() + w * h * 4) }; };

/* 1. cold boot to just before the title, snapshot; jacket at frame 600 */
let x = await boot();
let state = null, jacket = null;
for (let i = 1; i <= 600; i++) {
  x.run_frame();
  if (i === 432) { const p = x.snapshot_ptr();
    state = new Uint8Array(x.memory.buffer).slice(p, p + x.snapshot_len()); }
  if (i === 600) jacket = fbOf(x);
}
writeFileSync(`${outDir}/state.bin`, state);
writeFileSync(`${outDir}/jacket.rgba`, jacket.rgba);

/* "BEST" template from the jacket's top strip (digits excluded) */
const tpl = [];
for (let y = 0; y < 20; y++) for (let xx = 60; xx < 112; xx++) {
  const o = (y * jacket.w + xx) * 4;
  if (jacket.rgba[o] === 255 && jacket.rgba[o + 1] === 219 && jacket.rgba[o + 2] === 90) tpl.push([o, jacket.rgba[o], jacket.rgba[o + 1], jacket.rgba[o + 2]]);
}
const isTitle = rgba => tpl.filter(([o,r,g,b]) => rgba[o]===r && rgba[o+1]===g && rgba[o+2]===b).length > tpl.length*0.95;

/* 2. from the snapshot alone, no input, record until the title returns.
      The title is on screen at the start, so only look after frame 3000. */
x = await boot(state);
const VOLUME = 3;
const chunks = [];
let frames = 0, endFrame = -1;
let peakRaw = 0, peakScaled = 0, clipped = 0;
for (let i = 1; i <= 30000; i++) {
  x.run_frame();
  const { rgba } = fbOf(x);
  if (i > 3000 && isTitle(rgba)) { endFrame = i; break; }
  const len = x.audio_len();
  const raw = new Int16Array(x.memory.buffer, x.audio_ptr(), len);
  const scaled = new Int16Array(len);
  for (let j = 0; j < len; j++) {
    const v = raw[j] * VOLUME;
    if (Math.abs(raw[j]) > peakRaw) peakRaw = Math.abs(raw[j]);
    if (v > 32767 || v < -32768) clipped++;
    scaled[j] = Math.max(-32768, Math.min(32767, v));
    if (Math.abs(scaled[j]) > peakScaled) peakScaled = Math.abs(scaled[j]);
  }
  chunks.push(Buffer.from(scaled.buffer));
  frames = i;
}
if (endFrame < 0) throw new Error("title never returned");
const pcm = Buffer.concat(chunks);
writeFileSync(`${outDir}/track.pcm`, pcm);
const meta = { snapshotColdBootFrame: 432, jacketColdBootFrame: 600,
  jacketWidth: jacket.w, jacketHeight: jacket.h,
  trackFrames: frames, titleReturnedAtFrame: endFrame,
  sampleRate: x.audio_rate(), channels: 2,
  volume: VOLUME, peakRaw, peakScaled, clippedSamples: clipped,
  pcmBytes: pcm.length, pcmSha256: sha(pcm),
  seconds: pcm.length / 4 / x.audio_rate(),
  stateBytes: state.length, stateSha256: sha(state),
  jacketSha256: sha(jacket.rgba) };
writeFileSync(`${outDir}/track.json`, JSON.stringify(meta, null, 1) + "\n");
console.log(JSON.stringify(meta, null, 1));
