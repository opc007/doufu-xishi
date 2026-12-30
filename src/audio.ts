const D4 = 293.66;
/** D major pentatonic from D4 up. Every blade in a flurry takes the next note. */
const SCALE = [D4, 369.99, 440, 493.88, 587.33, 739.99, 880, 987.77, 1174.66];
const BARS = 4;

export class WorkshopAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private comp: DynamicsCompressorNode | null = null;
  private musicGain: GainNode | null = null;
  private timbre: BiquadFilterNode | null = null;
  private room: ConvolverNode | null = null;
  private sfxGain: GainNode | null = null;
  private scheduler: number | null = null;
  private nextNoteTime = 0;
  private step = 0;
  private phase = 0;
  private hard = false;
  private tense = false;
  private fireLevel = 0;
  private rush = false;
  private lastSlideAt = 0;
  private energy = 0;
  private noisePool: AudioBuffer | null = null;
  muted = false;

  async unlock(): Promise<void> {
    if (!this.ctx) {
      const Ctor =
        window.AudioContext ||
        (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor();

      this.comp = this.ctx.createDynamicsCompressor();
      this.comp.threshold.value = -14;
      this.comp.knee.value = 18;
      this.comp.ratio.value = 6;
      this.comp.attack.value = 0.004;
      this.comp.release.value = 0.14;

      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.9;

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = 0.36;

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = 0.95;

      this.timbre = this.ctx.createBiquadFilter();
      this.timbre.type = "lowpass";
      this.timbre.frequency.value = 2200;
      this.timbre.Q.value = 0.4;

      this.room = this.ctx.createConvolver();
      this.room.buffer = this.hall(1.5);
      const wet = this.ctx.createGain();
      wet.gain.value = 0.5;
      this.room.connect(wet);
      wet.connect(this.comp);

      this.musicGain.connect(this.timbre);
      this.timbre.connect(this.comp);
      this.sfxGain.connect(this.comp);
      this.comp.connect(this.master);
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === "suspended") {
      try {
        await this.ctx.resume();
      } catch {
        // ignore autoplay rejections
      }
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(muted ? 0 : 0.9, this.ctx.currentTime, 0.02);
    }
  }

  startMusic(): void {
    if (!this.ctx || this.scheduler !== null) return;
    this.step = 0;
    this.energy = 0;
    this.nextNoteTime = this.ctx.currentTime + 0.04;
    this.scheduler = window.setInterval(() => this.pumpSchedule(), 25);
  }

  stopMusic(): void {
    if (this.scheduler !== null) {
      window.clearInterval(this.scheduler);
      this.scheduler = null;
    }
    this.tense = false;
    this.fireLevel = 0;
    this.rush = false;
    if (this.musicGain && this.ctx) {
      this.musicGain.gain.setTargetAtTime(0.36, this.ctx.currentTime, 0.06);
    }
  }

  setMood(hard: boolean, phase: number, fire = 0): void {
    this.hard = hard;
    this.phase = phase;
    this.fireLevel = Math.max(0, Math.min(1, fire));
  }

  setRush(on: boolean): void {
    this.rush = on;
  }

  /** How many blades are in the air. The band fills in as they pile up and thins out after. */
  setBlades(count: number): void {
    const want = count >= 8 ? 1 : count >= 4 ? 0.82 : count >= 2 ? 0.55 : count === 1 ? 0.12 : 0;
    this.energy = Math.max(this.energy, want);
  }

  sixteenth(): number {
    const bpm = (this.hard ? 126 : 112) + this.phase * 8 + (this.rush ? 14 : 0);
    return 60 / bpm / 4;
  }

  wait(lead: number): number {
    if (!this.running()) return 0;
    const eighth = this.sixteenth() * 2;
    const target = this.ctx!.currentTime + lead;
    const base = this.nextNoteTime + (this.step % 2) * this.sixteenth();
    return base + Math.ceil((target - base) / eighth - 1e-6) * eighth - target;
  }

  /** Pulls a sound that is a frame early or late onto the nearest sixteenth. */
  private snap(at: number): number {
    if (!this.running()) return at;
    const step = this.sixteenth();
    const near = this.nextNoteTime + Math.round((at - this.nextNoteTime) / step) * step;
    return Math.abs(near - at) < 0.045 ? Math.max(this.ctx!.currentTime, near) : at;
  }

  private running(): boolean {
    return this.ctx !== null && this.scheduler !== null && this.ctx.state === "running";
  }

  /** One blade: a rush of air, then a drum, a string and ringing steel as it lands. */
  blade(index: number, of: number, lands: number, pan: number, ult = false): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const at = this.snap(now + lands);
    const last = index === of - 1;
    const out = this.panned(Math.max(-0.8, Math.min(0.8, pan)));
    this.air(now, at - now + 0.05, of > 2 ? 0.16 : 0.26, out);
    if (ult) {
      this.energy = 1;
      this.taiko(at, 0.95);
      this.crash(at, 0.3, 1.5);
      SCALE.slice(0, 7).forEach((f, i) => this.string(at + i * 0.016, f, 0.13, 1.4, out));
      for (let i = 0; i < 6; i += 1) this.steel(at + i * 0.028, 1500 + i * 310, 0.05, out);
      return;
    }
    if (of === 1) {
      this.taiko(at, 0.5);
      this.string(at, SCALE[0], 0.2, 1.1, out);
      this.string(at + 0.012, SCALE[4], 0.09, 0.9, out);
      this.steel(at, 1760, 0.085, out);
      return;
    }
    const note = SCALE[Math.min(SCALE.length - 1, index + (of === 2 ? 2 : 1))];
    this.taiko(at, last ? 0.62 : 0.3);
    this.string(at, note, 0.17, 0.6, out);
    this.steel(at, 1500 + index * 170, 0.05, out);
    if (!last) return;
    [SCALE[0], SCALE[2], SCALE[4], SCALE[6]].forEach((f, i) => this.string(at + i * 0.014, f, 0.11, 1.2, out));
    this.crash(at, of > 2 ? 0.17 : 0.09, 0.9);
  }

  /** The band sinks under water for a moment when the tofu is hit. */
  duck(): void {
    if (!this.ctx || !this.timbre) return;
    const now = this.ctx.currentTime;
    this.timbre.frequency.cancelScheduledValues(now);
    this.timbre.frequency.setTargetAtTime(260, now, 0.015);
    this.timbre.frequency.setTargetAtTime(this.brightness(), now + 0.32, 0.12);
  }

  private level(): number {
    return Math.min(1, this.energy + this.phase * 0.06 + this.fireLevel * 0.1 + (this.rush ? 0.16 : 0));
  }

  private brightness(): number {
    return 1700 * 7 ** this.level();
  }

  setTense(on: boolean): void {
    if (this.tense === on) return;
    this.tense = on;
    if (!this.ctx || !this.musicGain) return;
    this.musicGain.gain.setTargetAtTime(on ? 0.3 : 0.36, this.ctx.currentTime, 0.05);
    if (on) {
      this.drone();
      this.heartbeat(this.ctx.currentTime);
    }
  }

  slide(speed: number): void {
    if (!this.ctx || !this.sfxGain || speed < 0.14) return;
    const now = this.ctx.currentTime;
    if (now - this.lastSlideAt < 0.055) return;
    this.lastSlideAt = now;

    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(160 + Math.min(1, speed) * 85, now);
    osc.frequency.exponentialRampToValueAtTime(125, now + 0.065);
    filter.type = "bandpass";
    filter.frequency.value = 520 + Math.min(1, speed) * 260;
    filter.Q.value = 2;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.024, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.07);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.075);
  }

  warn(heavy = false): void {
    if (!this.ctx) return;
    const base = heavy ? 587.33 : 784;
    this.tone(base, 0.065, 0.065, "triangle", 0, base * 1.12);
    this.tone(base * 0.75, 0.09, 0.045, "sine", 0.032, base * 0.66);
    this.woodblock(this.ctx.currentTime, heavy ? 0.08 : 0.055, heavy ? 540 : 980, true);
  }

  whoosh(strong = false): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const dur = strong ? 0.3 : 0.21;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise(dur);
    const filter = this.ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.Q.value = strong ? 1.8 : 2.6;
    filter.frequency.setValueAtTime(strong ? 260 : 420, now);
    filter.frequency.exponentialRampToValueAtTime(strong ? 2400 : 3000, now + dur * 0.72);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(strong ? 0.32 : 0.2, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    src.start(now);

    // Steel blade shimmer
    this.tone(strong ? 1680 : 1960, 0.09, strong ? 0.045 : 0.028, "sine", 0.015, strong ? 920 : 1180);
  }

  chopBoard(heavy = false): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    // Deep wooden board thump
    this.tone(heavy ? 115 : 155, heavy ? 0.22 : 0.14, heavy ? 0.26 : 0.18, "sine", 0, 48);
    // Crisp wood crack
    this.woodblock(now, heavy ? 0.16 : 0.11, heavy ? 320 : 460, true);
    this.noiseBurst(heavy ? 0.12 : 0.08, heavy ? 0.12 : 0.075, 1100, "bandpass");
  }

  cut(size: number): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const s = Math.max(0.1, Math.min(1, size));
    // Wet crisp slice
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise(0.17);
    const filter = this.ctx.createBiquadFilter();
    filter.type = "highpass";
    filter.frequency.setValueAtTime(920, now);
    filter.frequency.exponentialRampToValueAtTime(2200, now + 0.12);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.18 + s * 0.2, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    src.start(now);

    // Impact punch
    this.tone(110 + s * 30, 0.2, 0.24, "sine", 0, 44);
    this.tone(240 + s * 90, 0.09, 0.09, "triangle", 0.005, 120);
    // Wet squish drop
    this.tone(520, 0.075, 0.06, "sine", 0.03, 210);
  }

  graze(streak = 1): void {
    // Rising pentatonic chime for dodge/graze streaks
    const scale = [587.33, 659.25, 783.99, 880.0, 987.77, 1174.66, 1318.51];
    const idx = Math.min(scale.length - 1, Math.max(0, streak - 1));
    const f = scale[idx];
    this.tone(f, 0.16, 0.09, "triangle", 0);
    this.tone(f * 1.5, 0.22, 0.055, "sine", 0.035);
    this.noiseBurst(0.08, 0.035, 3200, "highpass");
  }

  perfectJump(): void {
    const notes = [587.33, 783.99, 987.77, 1174.66];
    notes.forEach((n, i) => {
      this.tone(n, 0.18, 0.075, "triangle", i * 0.045);
      this.tone(n * 2, 0.14, 0.025, "sine", i * 0.045);
    });
  }

  jump(): void {
    this.tone(260, 0.14, 0.095, "triangle", 0, 560);
    this.tone(420, 0.12, 0.045, "sine", 0.02, 720);
  }

  land(): void {
    // Soft jiggly tofu thud
    this.tone(175, 0.09, 0.11, "sine", 0, 72);
    this.tone(280, 0.06, 0.045, "triangle", 0.015, 190);
    this.noiseBurst(0.05, 0.035, 600, "lowpass");
  }

  phaseBell(): void {
    // Bright metallic temple chime + drum
    this.tone(587.33, 0.34, 0.09, "triangle", 0);
    this.tone(880, 0.42, 0.07, "sine", 0.05);
    this.tone(1174.66, 0.5, 0.055, "sine", 0.1);
    if (this.ctx) this.kick(this.ctx.currentTime, 0.18);
  }

  laugh(big = false): void {
    const bursts = big ? [0, 0.11, 0.23, 0.38] : [0, 0.13, 0.27];
    bursts.forEach((delay, i) => {
      this.giggle(delay, 0.07 + (i % 2) * 0.015, big ? 0.07 : 0.052, 920 + i * 70);
    });
  }

  blast(): void {
    this.noiseBurst(0.28, 0.16, 480, "lowpass");
    this.noiseBurst(0.16, 0.1, 1800, "bandpass");
    this.tone(72, 0.34, 0.2, "sine", 0, 36);
    this.tone(148, 0.18, 0.08, "triangle", 0.02, 70);
    if (this.ctx) this.kick(this.ctx.currentTime, 0.28);
  }

  rage(): void {
    this.noiseBurst(0.24, 0.08, 700, "bandpass");
    this.tone(190, 0.2, 0.09, "sawtooth", 0, 110);
    this.tone(145, 0.26, 0.075, "square", 0.07, 92);
  }

  bean(chain: number): void {
    const scale = [587.33, 659.25, 739.99, 880, 987.77, 1174.66, 1318.51, 1479.98];
    const f = scale[Math.min(scale.length - 1, Math.max(0, chain - 1))];
    this.tone(f, 0.09, 0.06, "triangle", 0, f * 1.01);
    this.tone(f * 2, 0.06, 0.018, "sine", 0.01);
  }

  gold(): void {
    [987.77, 1318.51, 1760].forEach((f, i) => this.tone(f, 0.2, 0.055, "sine", i * 0.05));
  }

  treat(): void {
    [659.25, 880, 1174.66].forEach((f, i) => this.tone(f, 0.16, 0.06, "triangle", i * 0.06));
  }

  aromaFull(): void {
    [587.33, 739.99, 880, 1174.66, 1479.98].forEach((f, i) => this.tone(f, 0.26, 0.06, "triangle", i * 0.06));
  }

  leap(): void {
    this.tone(240, 0.34, 0.12, "triangle", 0, 1180);
    this.whoosh(true);
  }

  splat(): void {
    this.noiseBurst(0.22, 0.34, 900, "lowpass");
    this.noiseBurst(0.12, 0.2, 2600, "bandpass");
    this.tone(180, 0.22, 0.3, "sine", 0, 46);
    this.tone(760, 0.3, 0.05, "sine", 0.1, 260);
    if (this.ctx) this.gong(this.ctx.currentTime, 0.08, 0.5);
  }

  slap(count: number): void {
    this.noiseBurst(0.07, 0.24, 1500 + (count % 3) * 300, "bandpass");
    this.tone(260 + Math.min(count, 16) * 26, 0.07, 0.11, "triangle", 0, 150);
  }

  shieldBreak(): void {
    this.noiseBurst(0.2, 0.16, 4200, "highpass");
    [2093, 2637, 3136, 1760].forEach((f, i) => this.tone(f, 0.16, 0.035, "sine", i * 0.025, f * 0.8));
  }

  pinRoll(): void {
    this.noiseBurst(1, 0.09, 260, "lowpass");
    for (let i = 0; i < 6; i += 1) this.tone(96 + i * 6, 0.1, 0.09, "sine", i * 0.14, 70);
  }

  pinHit(): void {
    this.tone(120, 0.24, 0.24, "sine", 0, 50);
    this.tone(420, 0.2, 0.07, "sine", 0.04, 180);
  }

  lock(): void {
    this.tone(1244.5, 0.05, 0.07, "square", 0);
    this.tone(1661, 0.08, 0.05, "triangle", 0.05);
  }

  taunt(): void {
    this.tone(660, 0.1, 0.07, "triangle", 0, 880);
    this.tone(520, 0.14, 0.07, "triangle", 0.12, 780);
  }

  star(index: number): void {
    const f = [659.25, 880, 1174.66][index] ?? 1174.66;
    this.tone(f, 0.3, 0.09, "triangle", 0);
    this.tone(f * 2, 0.36, 0.035, "sine", 0.02);
  }

  tap(): void {
    if (this.ctx) this.woodblock(this.ctx.currentTime, 0.09, 720, true);
  }

  ember(level: number): void {
    const heat = Math.max(0.15, Math.min(1, level));
    this.noiseBurst(0.18 + heat * 0.14, 0.045 + heat * 0.05, 650 + heat * 900, "bandpass");
    this.tone(95 + heat * 45, 0.22, 0.055 + heat * 0.045, "sawtooth", 0, 130 + heat * 60);
  }

  deflate(): void {
    this.noiseBurst(0.42, 0.07, 700, "lowpass");
    this.tone(210, 0.38, 0.05, "sine", 0, 128);
    this.tone(156, 0.46, 0.035, "triangle", 0.12, 96);
  }

  comboWarn(): void {
    this.tone(146.83, 0.26, 0.085, "sawtooth", 0, 196);
    this.tone(220, 0.2, 0.07, "triangle", 0.05, 293.66);
    if (this.ctx) this.gong(this.ctx.currentTime, 0.08, 0.45);
  }

  ultWarn(): void {
    this.setTense(true);
    if (this.ctx) {
      const now = this.ctx.currentTime;
      this.gong(now, 0.16, 1.0);
      this.kick(now, 0.24);
      this.kick(now + 0.18, 0.2);
    }
    this.tone(110, 0.72, 0.085, "sawtooth", 0, 165);
    this.tone(116.5, 0.72, 0.065, "sawtooth", 0.02, 174);
  }

  ultHit(): void {
    this.chopBoard(true);
    if (this.ctx) this.gong(this.ctx.currentTime, 0.18, 0.85);
    this.tone(68, 0.48, 0.24, "sine", 0, 32);
    this.setTense(false);
  }

  smash(): void {
    this.tone(95, 0.28, 0.2, "sine", 0, 42);
    this.noiseBurst(0.18, 0.12, 950, "lowpass");
    this.tone(420, 0.12, 0.06, "triangle", 0.04, 240);
  }

  kiss(): void {
    const notes = [783.99, 987.77, 1174.66, 1567.98];
    notes.forEach((f, i) => this.tone(f, 0.22 + i * 0.04, 0.055, "sine", i * 0.08));
  }

  fail(): void {
    this.stopMusic();
    const notes = [293.66, 261.63, 220.0, 164.81];
    notes.forEach((f, i) => this.tone(f, 0.34, 0.09, "triangle", i * 0.12, f * 0.94));
    this.noiseBurst(0.32, 0.065, 600, "lowpass");
  }

  win(): void {
    this.stopMusic();
    const notes = [392.0, 493.88, 587.33, 783.99, 987.77];
    notes.forEach((freq, i) => {
      this.tone(freq, 0.28 + i * 0.05, 0.085, "triangle", i * 0.1);
      this.tone(freq * 1.5, 0.2, 0.03, "sine", i * 0.1 + 0.02);
    });
    if (this.ctx) this.gong(this.ctx.currentTime + 0.32, 0.1, 0.9);
  }

  private giggle(delay: number, duration: number, volume: number, freq: number): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime + delay;
    const noise = this.ctx.createBufferSource();
    const buffer = this.ctx.createBuffer(1, Math.floor(this.ctx.sampleRate * duration), this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
    noise.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(freq, now);
    filter.frequency.exponentialRampToValueAtTime(freq * 0.72, now + duration);
    filter.Q.value = 3.4;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    noise.start(now);
    noise.stop(now + duration + 0.02);
  }

  private pumpSchedule(): void {
    if (!this.ctx || !this.musicGain) return;
    const now = this.ctx.currentTime;
    if (now - this.nextNoteTime > 0.4) this.nextNoteTime = now + 0.02;
    while (this.nextNoteTime < now + 0.12) {
      this.scheduleStep(this.step, this.nextNoteTime);
      this.nextNoteTime += this.sixteenth();
      this.step = (this.step + 1) % (16 * BARS);
      this.energy = Math.max(0, this.energy - 1 / 20);
    }
  }

  private scheduleStep(step: number, t: number): void {
    if (!this.ctx || !this.musicGain || !this.timbre) return;
    const beat = step % 16;
    const bar = Math.floor(step / 16);

    if (this.tense) {
      if (beat % 4 === 0) this.heartbeat(t);
      if (beat % 2 === 0) this.shaker(t, 0.02 + (beat / 16) * 0.05);
      return;
    }

    const level = this.level();
    this.timbre.frequency.setTargetAtTime(this.brightness(), t, 0.06);
    this.musicGain.gain.setTargetAtTime(0.27 + level * 0.19, t, 0.05);

    const root = [146.83, 123.47, 98.0, 110.0][bar];
    const chord = [
      [293.66, 440.0, 587.33, 739.99],
      [246.94, 369.99, 493.88, 587.33],
      [293.66, 392.0, 493.88, 587.33],
      [277.18, 440.0, 554.37, 659.25],
    ][bar];

    // One blade: a slow drum, a low string and the flute.
    if (beat === 0) this.kick(t, 0.26);
    if (beat === 8) this.kick(t, 0.16);
    if (beat % 8 === 0) this.musicTone(root, 0.34, 0.12, "triangle", t);
    if (beat % 4 === 2) this.pluck(chord[(beat >> 2) % 4], 0.3, 0.05, t);
    const lead = [
      587.33, 0, 0, 659.25, 739.99, 0, 880.0, 0,
      739.99, 0, 0, 659.25, 587.33, 0, 493.88, 0,
      587.33, 0, 0, 739.99, 987.77, 0, 880.0, 0,
      659.25, 0, 554.37, 0, 659.25, 0, 0, 0,
    ][step >> 1];
    if (step % 2 === 0 && lead > 0) {
      this.flute(lead, this.sixteenth() * 3.4, 0.055, t);
      if (level > 0.6) this.flute(lead * 2, this.sixteenth() * 2.4, 0.022, t);
    }

    // Two or three: shaker, wood and a walking bass.
    if (level > 0.3) {
      this.shaker(t, beat % 4 === 2 ? 0.05 : beat % 2 === 0 ? 0.022 : 0.012);
      if (beat === 4 || beat === 12) this.woodblock(t, 0.1, 820, false);
      if (beat % 4 === 2) this.musicTone(root * (beat === 14 ? 1.5 : 1), 0.16, 0.1, "triangle", t);
    }
    // A flurry: rolling drums and running strings.
    if (level > 0.58) {
      if ([3, 6, 10, 11, 14].includes(beat)) this.kick(t, beat === 6 || beat === 14 ? 0.24 : 0.14);
      this.pluck(chord[[0, 2, 1, 3][beat % 4]] * 2, 0.12, beat % 4 === 0 ? 0.06 : 0.04, t);
      if (beat % 2 === 0) this.growl(root, this.sixteenth() * 1.7, 0.085, t);
    }
    // The storm: snare cracks and chord stabs in threes.
    if (level > 0.8) {
      if (beat === 4 || beat === 12) this.snare(t, 0.2);
      if ([0, 3, 6, 10, 12].includes(beat)) chord.forEach((f) => this.musicTone(f, 0.15, 0.045, "sawtooth", t));
    }
  }

  private panned(pan: number): AudioNode {
    const node = this.ctx!.createStereoPanner();
    node.pan.value = pan;
    node.connect(this.sfxGain!);
    if (this.room) node.connect(this.room);
    return node;
  }

  private envelope(t: number, attack: number, vol: number, dur: number, out: AudioNode): GainNode {
    const gain = this.ctx!.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(vol, t + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(attack + 0.02, dur));
    gain.connect(out);
    return gain;
  }

  private hiss(t: number, dur: number, type: BiquadFilterType, freq: number, q: number, out: AudioNode): BiquadFilterNode {
    const ctx = this.ctx!;
    if (!this.noisePool) {
      this.noisePool = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const data = this.noisePool.getChannelData(0);
      for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
    }
    const src = ctx.createBufferSource();
    src.buffer = this.noisePool;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    filter.Q.value = q;
    src.connect(filter);
    filter.connect(out);
    src.start(t, Math.random());
    src.stop(t + dur + 0.03);
    return filter;
  }

  private air(t: number, dur: number, vol: number, out: AudioNode): void {
    const gain = this.envelope(t, dur * 0.8, vol, dur + 0.05, out);
    const filter = this.hiss(t, dur + 0.05, "bandpass", 700, 1.6, gain);
    filter.frequency.setValueAtTime(700, t);
    filter.frequency.exponentialRampToValueAtTime(5200, t + dur);
  }

  private steel(t: number, freq: number, vol: number, out: AudioNode): void {
    [1, 1.483, 2.32, 3.17].forEach((ratio, i) => {
      const osc = this.ctx!.createOscillator();
      const dur = 0.5 / (1 + i * 0.7);
      osc.frequency.setValueAtTime(freq * ratio * 1.03, t);
      osc.frequency.exponentialRampToValueAtTime(freq * ratio, t + 0.05);
      osc.connect(this.envelope(t, 0.002, vol / (1 + i * 0.5), dur, out));
      osc.start(t);
      osc.stop(t + dur + 0.02);
    });
    this.hiss(t, 0.05, "highpass", 6500, 0.7, this.envelope(t, 0.002, vol * 1.6, 0.05, out));
  }

  private string(t: number, freq: number, vol: number, dur: number, out: AudioNode): void {
    const osc = this.ctx!.createOscillator();
    const filter = this.ctx!.createBiquadFilter();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(freq * 1.018, t);
    osc.frequency.exponentialRampToValueAtTime(freq, t + 0.06);
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(Math.min(9000, freq * 13), t);
    filter.frequency.exponentialRampToValueAtTime(freq * 1.6, t + dur * 0.6);
    osc.connect(filter);
    filter.connect(this.envelope(t, 0.003, vol, dur, out));
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  private taiko(t: number, vol: number): void {
    const out = this.panned(0);
    const osc = this.ctx!.createOscillator();
    osc.frequency.setValueAtTime(150, t);
    osc.frequency.exponentialRampToValueAtTime(52, t + 0.11);
    osc.connect(this.envelope(t, 0.003, vol, 0.42, out));
    osc.start(t);
    osc.stop(t + 0.45);
    this.hiss(t, 0.07, "lowpass", 900, 0.6, this.envelope(t, 0.002, vol * 0.5, 0.07, out));
  }

  private crash(t: number, vol: number, dur: number): void {
    this.hiss(t, dur, "highpass", 5200, 0.5, this.envelope(t, 0.004, vol, dur, this.panned(0)));
  }

  private growl(freq: number, dur: number, vol: number, t: number): void {
    const osc = this.ctx!.createOscillator();
    const filter = this.ctx!.createBiquadFilter();
    osc.type = "sawtooth";
    osc.frequency.value = freq / 2;
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(900, t);
    filter.frequency.exponentialRampToValueAtTime(180, t + dur);
    osc.connect(filter);
    filter.connect(this.envelope(t, 0.006, vol, dur, this.musicGain!));
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  private snare(t: number, vol: number): void {
    this.hiss(t, 0.13, "bandpass", 2100, 0.6, this.envelope(t, 0.002, vol, 0.13, this.musicGain!));
  }

  private hall(seconds: number): AudioBuffer {
    const ctx = this.ctx!;
    const buffer = ctx.createBuffer(2, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
    for (let c = 0; c < 2; c += 1) {
      const data = buffer.getChannelData(c);
      let smooth = 0;
      for (let i = 0; i < data.length; i += 1) {
        const k = i / data.length;
        smooth += (Math.random() * 2 - 1 - smooth) * (0.75 - k * 0.55);
        data[i] = smooth * (1 - k) ** 3.2;
      }
    }
    return buffer;
  }

  private kick(t: number, vol: number): void {
    if (!this.ctx || !this.musicGain) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(145, t);
    osc.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(vol, t + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    osc.connect(gain);
    gain.connect(this.musicGain);
    osc.start(t);
    osc.stop(t + 0.18);
  }

  private woodblock(t: number, vol: number, freq: number, sfx: boolean): void {
    if (!this.ctx) return;
    const dest = sfx ? this.sfxGain : this.musicGain;
    if (!dest) return;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.72, t + 0.045);
    filter.type = "bandpass";
    filter.frequency.value = freq * 1.2;
    filter.Q.value = 3.2;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(vol, t + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.055);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    osc.start(t);
    osc.stop(t + 0.06);
  }

  private shaker(t: number, vol: number): void {
    if (!this.ctx || !this.musicGain) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise(0.045);
    const filter = this.ctx.createBiquadFilter();
    filter.type = "highpass";
    filter.frequency.value = 5200;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(vol, t + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.04);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicGain);
    src.start(t);
  }

  private gong(t: number, vol: number, dur: number): void {
    if (!this.ctx || !this.sfxGain) return;
    const freqs = [110, 152, 234, 311, 415];
    freqs.forEach((f, i) => {
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      osc.type = i % 2 === 0 ? "sine" : "triangle";
      osc.frequency.setValueAtTime(f, t);
      osc.frequency.exponentialRampToValueAtTime(f * 0.96, t + dur);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(vol / (i + 1.2), t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(gain);
      gain.connect(this.sfxGain!);
      osc.start(t);
      osc.stop(t + dur + 0.04);
    });
  }

  private flute(freq: number, dur: number, vol: number, t: number): void {
    if (!this.ctx || !this.musicGain) return;
    const osc = this.ctx.createOscillator();
    const vib = this.ctx.createOscillator();
    const vibGain = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = freq;
    vib.frequency.value = 5.4;
    vibGain.gain.value = 4.2;
    vib.connect(vibGain);
    vibGain.connect(osc.frequency);
    filter.type = "lowpass";
    filter.frequency.value = 2100;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(vol, t + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicGain);
    osc.start(t);
    vib.start(t);
    osc.stop(t + dur + 0.02);
    vib.stop(t + dur + 0.02);
  }

  private pluck(freq: number, dur: number, vol: number, t: number): void {
    if (!this.ctx || !this.musicGain) return;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.992, t + dur);
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(2800, t);
    filter.frequency.exponentialRampToValueAtTime(680, t + dur);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(vol, t + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicGain);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  private drone(): void {
    this.tone(55, 0.85, 0.065, "sawtooth", 0, 52);
    this.tone(58.5, 0.9, 0.045, "sine", 0.02);
  }

  private heartbeat(t: number): void {
    if (!this.ctx || !this.musicGain) return;
    const pulse = (at: number, f: number, v: number) => {
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(f, at);
      osc.frequency.exponentialRampToValueAtTime(36, at + 0.09);
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(v, at + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.11);
      osc.connect(gain);
      gain.connect(this.musicGain!);
      osc.start(at);
      osc.stop(at + 0.12);
    };
    pulse(t, 76, 0.14);
    pulse(t + 0.13, 66, 0.1);
  }

  private tone(
    freq: number,
    dur: number,
    vol: number,
    type: OscillatorType,
    delay = 0,
    endFreq?: number,
  ): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + dur);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(vol, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  private musicTone(freq: number, dur: number, vol: number, type: OscillatorType, t: number): void {
    if (!this.ctx || !this.musicGain) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain);
    gain.connect(this.musicGain);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  private noise(seconds: number): AudioBuffer {
    const ctx = this.ctx!;
    const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      const env = 1 - i / data.length;
      data[i] = (Math.random() * 2 - 1) * env;
    }
    return buffer;
  }

  private noiseBurst(
    seconds: number,
    vol: number,
    freq = 1200,
    type: BiquadFilterType = "lowpass",
  ): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise(seconds);
    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    const gain = this.ctx.createGain();
    gain.gain.value = vol;
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    src.start(now);
  }
}
