export class WorkshopAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private timer: number | null = null;
  private step = 0;
  private phase = 0;
  private hard = false;
  private tense = false;
  muted = false;

  async unlock(): Promise<void> {
    if (!this.ctx) {
      const Ctor = window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.musicGain = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.86;
      this.musicGain.gain.value = 0.28;
      this.musicGain.connect(this.master);
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === "suspended") await this.ctx.resume();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.86;
    if (muted) window.speechSynthesis?.cancel();
  }

  startMusic(): void {
    if (!this.ctx || this.timer !== null) return;
    this.step = 0;
    this.timer = window.setInterval(() => this.tickMusic(), this.hard ? 150 : 176);
  }

  stopMusic(): void {
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
    this.tense = false;
    if (this.musicGain && this.ctx) this.musicGain.gain.setTargetAtTime(0.28, this.ctx.currentTime, 0.05);
  }

  setMood(hard: boolean, phase: number): void {
    this.hard = hard;
    this.phase = phase;
  }

  setTense(on: boolean): void {
    this.tense = on;
    if (!this.ctx || !this.musicGain) return;
    this.musicGain.gain.setTargetAtTime(on ? 0.06 : 0.28, this.ctx.currentTime, 0.08);
    if (on) {
      this.drone();
      this.heartbeat();
    }
  }

  slide(speed: number): void {
    if (!this.ctx || !this.master || speed < 0.08) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();
    osc.type = "triangle";
    osc.frequency.value = 150 + speed * 70;
    filter.type = "lowpass";
    filter.frequency.value = 640;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.028, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.08);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  warn(): void {
    this.tone(784, 0.045, 0.045, "square");
    this.tone(523, 0.07, 0.03, "triangle", 0.025);
  }

  whoosh(strong = false): void {
    if (!this.ctx || !this.master) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    src.buffer = this.noise(strong ? 0.28 : 0.2);
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(strong ? 280 : 420, now);
    filter.frequency.exponentialRampToValueAtTime(strong ? 1800 : 2400, now + 0.16);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(strong ? 0.26 : 0.14, now + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + (strong ? 0.28 : 0.2));
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    src.start(now);
  }

  cut(size: number): void {
    if (!this.ctx || !this.master) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    src.buffer = this.noise(0.16);
    filter.type = "highpass";
    filter.frequency.value = 860;
    gain.gain.setValueAtTime(0.16 + size * 0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    src.start(now);
    this.tone(92 + size * 36, 0.18, 0.16, "sine");
    this.tone(180, 0.08, 0.05, "triangle", 0.01);
  }

  graze(): void {
    this.whoosh(false);
    this.tone(1046, 0.05, 0.035, "sine");
  }

  jump(): void {
    this.tone(320, 0.08, 0.04, "triangle");
    this.tone(480, 0.1, 0.03, "sine", 0.04);
  }

  land(): void {
    this.tone(140, 0.08, 0.06, "sine");
    this.noiseBurst(0.06, 0.03);
  }

  phaseBell(): void {
    this.tone(659, 0.16, 0.07, "triangle");
    this.tone(988, 0.22, 0.045, "sine", 0.05);
  }

  laugh(big = false): void {
    const notes = big ? [520, 660, 780, 620, 840] : [560, 700, 640];
    notes.forEach((freq, i) => this.tone(freq, 0.12, big ? 0.07 : 0.05, "triangle", i * 0.09));
  }

  rage(): void {
    this.noiseBurst(0.22, 0.05);
    this.tone(180, 0.18, 0.08, "sawtooth");
    this.tone(140, 0.22, 0.06, "square", 0.08);
  }

  pant(): void {
    this.noiseBurst(0.18, 0.035);
    this.tone(210, 0.16, 0.03, "sine", 0.04);
  }

  ember(level: number): void {
    const heat = Math.max(0.15, Math.min(1, level));
    this.noiseBurst(0.16 + heat * 0.12, 0.03 + heat * 0.03);
    this.tone(90 + heat * 40, 0.2, 0.04 + heat * 0.04, "sawtooth");
  }

  deflate(): void {
    this.noiseBurst(0.28, 0.04);
    this.tone(196, 0.28, 0.05, "sine");
    this.tone(146, 0.36, 0.04, "triangle", 0.08);
  }

  comboWarn(): void {
    this.setTense(true);
    this.tone(146, 0.28, 0.05, "sawtooth");
    this.tone(220, 0.16, 0.04, "square", 0.04);
  }

  comboEnd(): void {
    this.setTense(false);
  }

  ultWarn(): void {
    this.setTense(true);
    this.tone(110, 0.5, 0.05, "sawtooth");
    this.tone(116, 0.55, 0.04, "sawtooth", 0.02);
  }

  ultHit(): void {
    this.whoosh(true);
    this.tone(62, 0.42, 0.16, "sine");
    this.tone(980, 0.18, 0.04, "square", 0.02);
    this.setTense(false);
  }

  smash(): void {
    this.tone(90, 0.22, 0.14, "sine");
    this.noiseBurst(0.16, 0.08);
    this.tone(420, 0.1, 0.04, "triangle", 0.04);
  }

  kiss(): void {
    this.tone(784, 0.12, 0.04, "sine");
    this.tone(988, 0.16, 0.035, "triangle", 0.08);
    this.tone(1174, 0.22, 0.03, "sine", 0.16);
  }

  fail(): void {
    this.stopMusic();
    this.tone(180, 0.4, 0.1, "sine");
    this.tone(120, 0.55, 0.08, "triangle", 0.08);
    this.noiseBurst(0.35, 0.08);
  }

  win(): void {
    this.stopMusic();
    const notes = [392, 494, 587, 784];
    notes.forEach((freq, i) => this.tone(freq, 0.22, 0.06, "triangle", i * 0.12));
    this.tone(196, 0.5, 0.08, "sine", 0.04);
  }

  speak(text: string): void {
    if (this.muted || !("speechSynthesis" in window)) return;
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = "zh-CN";
    utter.rate = 1.12;
    utter.pitch = 1.28;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utter);
  }

  private tickMusic(): void {
    if (!this.ctx || !this.musicGain) return;
    const tempo = (this.hard ? 150 : 176) - this.phase * 8 - (this.tense ? 20 : 0);
    if (this.timer !== null) {
      window.clearInterval(this.timer);
      this.timer = window.setInterval(() => this.tickMusic(), Math.max(112, tempo));
    }
    if (this.tense) {
      if (this.step % 2 === 0) this.heartbeat();
      this.step += 1;
      return;
    }
    const scale = [293.66, 329.63, 392.0, 440.0, 493.88, 587.33];
    const melody = [0, 2, 4, 2, 5, 4, 2, 1, 0, 2, 3, 4, 2, 0, 1, 2];
    const note = scale[melody[this.step % melody.length]];
    if (this.step % 2 === 0) this.flute(note, 0.28, 0.045);
    if (this.step % 4 === 0) this.pluck(note / 2, 0.22, 0.04);
    if (this.step % 4 === 2) this.musicTone(73.4, 0.16, 0.05, "sine");
    if (this.step % 2 === 0) this.wood(0.03);
    if ((this.hard || this.phase >= 1) && this.step % 2 === 1) this.wood(0.018);
    if (this.phase >= 2 && this.step % 4 === 1) this.flute(note * 2, 0.12, 0.02);
    this.step += 1;
  }

  private flute(freq: number, dur: number, vol: number): void {
    if (!this.ctx || !this.musicGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const vibrato = this.ctx.createOscillator();
    const vibGain = this.ctx.createGain();
    const gain = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();
    osc.type = "sine";
    osc.frequency.value = freq;
    vibrato.frequency.value = 5.2;
    vibGain.gain.value = 4.5;
    vibrato.connect(vibGain);
    vibGain.connect(osc.frequency);
    filter.type = "lowpass";
    filter.frequency.value = 1800;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(vol, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicGain);
    osc.start(now);
    vibrato.start(now);
    osc.stop(now + dur + 0.02);
    vibrato.stop(now + dur + 0.02);
  }

  private pluck(freq: number, dur: number, vol: number): void {
    if (!this.ctx || !this.musicGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.98, now + dur);
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(gain);
    gain.connect(this.musicGain);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  private wood(vol: number): void {
    if (!this.ctx || !this.musicGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = "square";
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.04);
    osc.connect(gain);
    gain.connect(this.musicGain);
    osc.start(now);
    osc.stop(now + 0.05);
  }

  private drone(): void {
    this.tone(55, 0.8, 0.05, "sawtooth");
    this.tone(58.5, 0.9, 0.035, "sine", 0.02);
  }

  private heartbeat(): void {
    this.tone(68, 0.09, 0.07, "sine");
    this.tone(62, 0.12, 0.05, "sine", 0.12);
  }

  private tone(freq: number, dur: number, vol: number, type: OscillatorType, delay = 0): void {
    if (!this.ctx || !this.master) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(vol, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  private musicTone(freq: number, dur: number, vol: number, type: OscillatorType): void {
    if (!this.ctx || !this.musicGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(vol, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(gain);
    gain.connect(this.musicGain);
    osc.start(now);
    osc.stop(now + dur + 0.02);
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

  private noiseBurst(seconds: number, vol: number): void {
    if (!this.ctx || !this.master) return;
    const src = this.ctx.createBufferSource();
    const gain = this.ctx.createGain();
    src.buffer = this.noise(seconds);
    gain.gain.value = vol;
    src.connect(gain);
    gain.connect(this.master);
    src.start();
  }
}
