export class WorkshopAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private comp: DynamicsCompressorNode | null = null;
  private musicGain: GainNode | null = null;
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

      this.musicGain.connect(this.comp);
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

  setTense(on: boolean): void {
    if (this.tense === on) return;
    this.tense = on;
    if (!this.ctx || !this.musicGain) return;
    this.musicGain.gain.setTargetAtTime(on ? 0.24 : 0.36, this.ctx.currentTime, 0.07);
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
    this.setTense(true);
    this.tone(146.83, 0.26, 0.085, "sawtooth", 0, 196);
    this.tone(220, 0.2, 0.07, "triangle", 0.05, 293.66);
    if (this.ctx) this.gong(this.ctx.currentTime, 0.08, 0.45);
  }

  comboEnd(): void {
    this.setTense(false);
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
    this.whoosh(true);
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
    const ahead = 0.12;
    while (this.nextNoteTime < this.ctx.currentTime + ahead) {
      this.scheduleStep(this.step, this.nextNoteTime);
      const stepSec = this.stepDuration();
      this.nextNoteTime += stepSec;
      this.step = (this.step + 1) % 32;
    }
  }

  private stepDuration(): number {
    const baseBpm = this.hard ? 132 : 118;
    const bpm = baseBpm + this.phase * 10 + this.fireLevel * 12 + (this.tense ? 14 : 0) + (this.rush ? 24 : 0);
    return 60 / bpm / 2; // 8th notes
  }

  private scheduleStep(step: number, t: number): void {
    if (!this.ctx || !this.musicGain) return;

    if (this.tense) {
      if (step % 4 === 0) this.heartbeat(t);
      if (step % 2 === 1) this.shaker(t, 0.032);
      if (step % 8 === 0) this.kick(t, 0.18);
      if (step % 8 === 4) this.woodblock(t, 0.06, 680, false);
      return;
    }

    // D major pentatonic: D E F# A B
    const melody = [
      587.33, 0, 659.25, 739.99, 880.0, 0, 739.99, 659.25,
      587.33, 0, 493.88, 587.33, 659.25, 0, 0, 0,
      739.99, 0, 880.0, 987.77, 1174.66, 0, 987.77, 880.0,
      739.99, 659.25, 587.33, 659.25, 587.33, 0, 0, 0,
    ];
    const bass = [146.83, 146.83, 123.47, 123.47, 164.81, 164.81, 110.0, 146.83];
    const arp = [293.66, 369.99, 440.0, 587.33, 440.0, 369.99];

    // Driving rhythm section
    if (step % 4 === 0) this.kick(t, this.hard ? 0.22 : 0.18);
    if (step % 8 === 6 && (this.hard || this.phase >= 1)) this.kick(t, 0.12);
    if (step % 4 === 2) this.woodblock(t, this.hard ? 0.065 : 0.052, 820 + (step % 8 === 2 ? 120 : 0), false);
    if (this.hard || this.phase >= 1 || this.fireLevel > 0.35) {
      this.shaker(t, step % 2 === 1 ? 0.028 : 0.016);
    }
    if (step % 8 === 7 && this.phase >= 2) this.woodblock(t, 0.04, 1120, false);

    // Bass groove
    if (step % 4 === 0 || step % 4 === 2) {
      const bf = bass[Math.floor(step / 4) % bass.length];
      this.musicTone(bf, 0.22, step % 4 === 0 ? 0.095 : 0.065, "triangle", t);
    }

    // Plucked guzheng arpeggio
    const af = arp[step % arp.length];
    if (step % 2 === 0 || this.hard || this.fireLevel > 0.45) {
      this.pluck(af * (this.fireLevel > 0.65 ? 1.5 : 1), 0.19, 0.048, t);
    }

    // Bamboo flute lead
    const mf = melody[step];
    if (mf > 0) {
      this.flute(mf, this.stepDuration() * 1.9, 0.058, t);
    }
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
