/**
 * Music and ambience, synthesized: a calm generative piece whose mood follows the company (bright, calm,
 * tense), with long rests between the pieces, and the sound of the region that is on screen. Both have their
 * own volume; the sound button silences everything.
 */
import type { RegionKey } from '@power-tycoon/engine';
import { PREFS } from './prefs.js';
import type { Weather } from './scene/weather.js';
import { SND } from './sound.js';

export type MusicMood = 'calm' | 'bright' | 'tense';

/** Four chords (MIDI notes, root first) and the scale of the plucked melody per mood. */
const SCORE: Record<MusicMood, { beat: number; chords: number[][]; scale: number[] }> = {
  calm: {
    beat: 0.92,
    chords: [
      [48, 55, 64, 71],
      [45, 52, 60, 67],
      [41, 48, 57, 64],
      [43, 50, 59, 62],
    ],
    scale: [67, 69, 72, 74, 76, 79],
  },
  bright: {
    beat: 0.72,
    chords: [
      [50, 57, 66, 69],
      [55, 62, 71, 74],
      [47, 54, 62, 69],
      [45, 57, 61, 64],
    ],
    scale: [69, 71, 74, 76, 78, 81, 83],
  },
  tense: {
    beat: 1.0,
    chords: [
      [45, 52, 57, 60],
      [41, 48, 56, 60],
      [38, 50, 53, 57],
      [40, 47, 56, 59],
    ],
    scale: [69, 71, 72, 76, 77, 81],
  },
};
const BEATS = 8;
/** Bars of one piece, then so many seconds of silence: a loop without rests wears on the player. */
const BARS = 12;
const REST = 50;
const hz = (m: number): number => 440 * 2 ** ((m - 69) / 12);

let mood: MusicMood = 'calm';
let musicOut: GainNode | null = null;
let ambOut: GainNode | null = null;
let bar = 0;
let nextBar = 0;
let timer: ReturnType<typeof setInterval> | undefined;
let amb: { key: string; gain: GainNode; stop: () => void } | null = null;
let region: RegionKey | null = null;
let weather: Weather | undefined;
let step = 2;

const audible = (): boolean => SND.on && !document.hidden;

/** Mood of the company: money trouble or the last place late in the game is tense, the lead bright. */
export function musicMood(o: {
  cash: number;
  loan: number;
  creditLimit: number;
  rank: number;
  players: number;
  turn: number;
}): MusicMood {
  if (o.cash < 1e6 && o.loan > o.creditLimit * 0.9) return 'tense';
  if (o.turn >= 6 && o.rank === 1) return 'bright';
  if (o.turn >= 6 && o.rank === o.players && o.players > 1) return 'tense';
  return 'calm';
}
/** The mood changes with the next bar. */
export function setMood(m: MusicMood): void {
  mood = m;
}

function note(
  c: AudioContext,
  f: number,
  t: number,
  len: number,
  v: number,
  type: OscillatorType,
  attack: number,
): void {
  const o = c.createOscillator(),
    g = c.createGain();
  o.type = type;
  o.frequency.value = f;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(v, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(g).connect(musicOut!);
  o.start(t);
  o.stop(t + len + 0.05);
}

/** One bar: a soft chord, a bass note and a few plucked notes that wander up and down the scale. */
function playBar(c: AudioContext, t: number): void {
  const S = SCORE[mood],
    chord = S.chords[bar % S.chords.length]!,
    len = S.beat * BEATS;
  chord.slice(1).forEach((m, i) => note(c, hz(m), t + i * 0.05, len * 1.15, 0.035, 'triangle', len * 0.3));
  note(c, hz(chord[0]! - 12), t, len * 0.9, 0.07, 'sine', 0.08);
  // the first and last bar of a piece stay without melody
  if (bar === 0 || bar === BARS - 1) return;
  for (let b = 0; b < BEATS; b++) {
    // audio variation, not game randomness
    if (Math.random() > (mood === 'bright' ? 0.62 : 0.42)) continue;
    step = Math.max(0, Math.min(S.scale.length - 1, step + Math.floor(Math.random() * 5) - 2));
    const at = t + b * S.beat + (Math.random() < 0.2 ? S.beat / 2 : 0),
      f = hz(S.scale[step]!);
    note(c, f, at, 1.6, 0.05, 'sine', 0.006);
    note(c, f * 2, at, 0.5, 0.012, 'sine', 0.004);
    // a soft echo
    note(c, f, at + S.beat * 0.75, 1.2, 0.015, 'sine', 0.01);
  }
}

function noiseLoop(
  c: AudioContext,
  out: AudioNode,
  freq: number,
  q: number,
  v: number,
  lfo: number,
  depth: number,
): () => void {
  const b = c.createBuffer(1, c.sampleRate * 4, c.sampleRate),
    a = b.getChannelData(0);
  for (let i = 0; i < a.length; i++) a[i] = Math.random() * 2 - 1;
  const s = c.createBufferSource(),
    f = c.createBiquadFilter(),
    g = c.createGain(),
    o = c.createOscillator(),
    d = c.createGain();
  s.buffer = b;
  s.loop = true;
  f.type = 'bandpass';
  f.frequency.value = freq;
  f.Q.value = q;
  g.gain.value = v;
  // swells: gusts and waves
  o.frequency.value = lfo;
  d.gain.value = v * depth;
  o.connect(d).connect(g.gain);
  s.connect(f).connect(g).connect(out);
  s.start();
  o.start();
  return () => {
    s.stop();
    o.stop();
  };
}
function chirp(c: AudioContext, out: AudioNode, f: number, f2: number, len: number, v: number, at = 0): void {
  const t = c.currentTime + at,
    o = c.createOscillator(),
    g = c.createGain();
  o.frequency.setValueAtTime(f, t);
  o.frequency.exponentialRampToValueAtTime(f2, t + len);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(v, t + len * 0.2);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + len + 0.02);
}

/** Now and then a voice of the region: larks, gulls, cicadas, cowbells. */
function voice(c: AudioContext, out: AudioNode, r: RegionKey): void {
  const x = Math.random();
  if (r === 'ns') {
    if (x < 0.5) for (let i = 0; i < 3; i++) chirp(c, out, 1250, 780, 0.28, 0.02, i * 0.34);
  } else if (r === 'ib') {
    for (let i = 0; i < 14; i++) chirp(c, out, 4300, 4100, 0.04, 0.007, i * 0.075);
  } else if (r === 'al') {
    if (x < 0.6) for (const f of [523, 1310, 2093]) chirp(c, out, f, f * 0.995, 0.9, f === 523 ? 0.018 : 0.007, 0);
  } else for (let i = 0; i < 4 + x * 4; i++) chirp(c, out, 2600 + Math.random() * 1400, 3300, 0.07, 0.012, i * 0.11);
}

function startAmbience(c: AudioContext, r: RegionKey, w?: Weather): void {
  const gain = c.createGain();
  gain.gain.setValueAtTime(0, c.currentTime);
  gain.gain.linearRampToValueAtTime(1, c.currentTime + 1.2);
  gain.connect(ambOut!);
  const stops: (() => void)[] = [];
  const wind = w === 'storm' ? 0.4 : w === 'calm' || w === 'dark' ? 0.03 : 0.07;
  stops.push(noiseLoop(c, gain, w === 'storm' ? 520 : 330, 0.6, wind, 0.13, 0.55));
  if (r === 'ns') stops.push(noiseLoop(c, gain, 700, 0.4, w === 'storm' ? 0.28 : 0.09, 0.11, 0.9));
  if (r === 'al' && !w) stops.push(noiseLoop(c, gain, 1700, 0.8, 0.025, 0.3, 0.25));
  if (w === 'storm') stops.push(noiseLoop(c, gain, 5200, 0.5, 0.05, 0.4, 0.3));
  const iv = w
    ? undefined
    : setInterval(() => {
        if (audible() && Math.random() < 0.55) voice(c, gain, r);
      }, 3800);
  amb = {
    key: r + (w ?? ''),
    gain,
    stop: () => {
      clearInterval(iv);
      gain.gain.cancelScheduledValues(c.currentTime);
      gain.gain.setTargetAtTime(0, c.currentTime, 0.35);
      setTimeout(() => {
        stops.forEach((f) => f());
        gain.disconnect();
      }, 1800);
    },
  };
}

/** The region on screen (null: the office, silence), optionally with the weather of a film scene. */
export function ambience(r: RegionKey | null, w?: Weather): void {
  region = r;
  weather = w;
  sync();
}

/** Brings volumes, ambience and music in line with the settings; call after changing them. */
export function sync(): void {
  const c = SND.ctx;
  if (!c || !musicOut || !ambOut) return;
  const on = audible();
  musicOut.gain.setTargetAtTime(on ? PREFS.music * 1.5 : 0, c.currentTime, 0.25);
  ambOut.gain.setTargetAtTime(on ? PREFS.ambience * 1.2 : 0, c.currentTime, 0.25);
  const want = region && on && PREFS.ambience > 0 ? region + (weather ?? '') : null;
  if (amb && amb.key !== want) {
    amb.stop();
    amb = null;
  }
  if (want && !amb) startAmbience(c, region!, weather);
}

function tick(): void {
  const c = SND.ctx;
  if (!c || c.state !== 'running' || !audible() || PREFS.music <= 0) return;
  if (nextBar < c.currentTime) nextBar = c.currentTime + 0.1;
  if (nextBar > c.currentTime + 0.6) return;
  playBar(c, nextBar);
  nextBar += SCORE[mood].beat * BEATS;
  if (++bar >= BARS) {
    bar = 0;
    nextBar += REST;
  }
}

/** Starts the audio with the first click or key: browsers allow no sound before. */
export function initMusic(): void {
  const start = (): void => {
    if (!SND.on) return;
    SND.init();
    const c = SND.ctx;
    if (!c) return;
    window.removeEventListener('pointerdown', start);
    window.removeEventListener('keydown', start);
    if (musicOut) return;
    const warm = c.createBiquadFilter();
    warm.type = 'lowpass';
    warm.frequency.value = 2600;
    warm.connect(c.destination);
    musicOut = c.createGain();
    musicOut.gain.value = 0;
    musicOut.connect(warm);
    ambOut = c.createGain();
    ambOut.gain.value = 0;
    ambOut.connect(c.destination);
    nextBar = c.currentTime + 1.5;
    timer ??= setInterval(tick, 200);
    sync();
  };
  window.addEventListener('pointerdown', start);
  window.addEventListener('keydown', start);
  document.addEventListener('visibilitychange', sync);
}
