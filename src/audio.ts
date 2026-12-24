export class WorkshopAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private timer: number | null = null;
  private step = 0;
  private phase = 0;
  muted = false;

  async unlock(): Promise<void> {
    if (!this.ctx) {
      const Ctor = window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.musicGain = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.8;
      this.musicGain.gain.value = 0.22;
      this.musicGain.connect(this.master);
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === "suspended") await this.ctx.resume();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.8;
  }

  startMusic(): void {
    if (!this.ctx || this.timer !== null) return;
    this.step = 0;
    this.timer = window.setInterval(() => this.tickMusic(), 180);
  }

  stopMusic(): void {
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
  }

  setPhase(phase: number): void {
    this.phase = phase;
  }

  slide(speed: number): void {
    if (!this.ctx || !this.master || speed < 0.08) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();
    osc.type = "triangle";
    osc.frequency.value = 140 + speed * 80;
    filter.type = "lowpass";
    filter.frequency.value = 700;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.03, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.08);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  warn(): void {
    this.tone(740, 0.05, 0.05, "square");
    this.tone(520, 0.07, 0.035, "triangle", 0.03);
  }

  whoosh(strong = false): void {
    if (!this.ctx || !this.master) return;
    const now = this.ctx.currentTime;
    const buffer = this.noise(0.22);
    const src = this.ctx.createBufferSource();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    src.buffer = buffer;
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(400, now);
    filter.frequency.exponentialRampToValueAtTime(strong ? 2400 : 1600, now + 0.16);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(strong ? 0.22 : 0.12, now + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    src.start(now);
  }

  cut(size: number): void {
    if (!this.ctx || !this.master) return;
    const now = this.ctx.currentTime;
    const buffer = this.noise(0.16);
    const src = this.ctx.createBufferSource();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    src.buffer = buffer;
    filter.type = "highpass";
    filter.frequency.value = 900;
    gain.gain.setValueAtTime(0.18 + size * 0.2, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    src.start(now);
    this.tone(90 + size * 40, 0.16, 0.16, "sine");
  }

  graze(): void {
    this.whoosh(false);
    this.tone(980, 0.06, 0.04, "sine");
  }

  phaseBell(): void {
    this.tone(620, 0.18, 0.08, "triangle");
    this.tone(930, 0.22, 0.05, "sine", 0.05);
  }

  fail(): void {
    this.stopMusic();
    this.tone(180, 0.4, 0.1, "sine");
    this.tone(120, 0.55, 0.08, "triangle", 0.08);
    this.noiseBurst(0.35, 0.08);
  }

  win(): void {
    this.stopMusic();
    this.tone(523, 0.16, 0.08, "triangle");
    this.tone(659, 0.18, 0.07, "triangle", 0.12);
    this.tone(784, 0.28, 0.08, "sine", 0.24);
    this.tone(196, 0.4, 0.1, "sine", 0.02);
  }

  private tickMusic(): void {
    if (!this.ctx || !this.musicGain) return;
    const tempo = 180 - this.phase * 12;
    if (this.timer !== null) {
      window.clearInterval(this.timer);
      this.timer = window.setInterval(() => this.tickMusic(), tempo);
    }
    const scale = [196, 220, 262, 294, 330, 392];
    const note = scale[this.step % scale.length];
    if (this.step % 2 === 0) this.musicTone(note, 0.16, 0.05, "triangle");
    if (this.step % 4 === 0) this.musicTone(98, 0.12, 0.07, "sine");
    if (this.phase >= 2 && this.step % 2 === 1) this.musicTone(note * 2, 0.08, 0.025, "sine");
    if (this.phase >= 4 && this.step % 1 === 0) this.musicTone(147, 0.05, 0.03, "square");
    this.step += 1;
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
