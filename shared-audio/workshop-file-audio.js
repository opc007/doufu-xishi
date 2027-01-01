/** File-backed WorkshopAudio. Timing stays on the original sixteenth grid. */
export class WorkshopFileAudio {
  constructor(play) {
    this.play = play;
    this.muted = false;
    this.hard = false;
    this.phase = 0;
    this.rush = false;
    this.tense = false;
    this.blades = 0;
    this.fire = 0;
    this.musicOn = false;
    this.startedAt = 0;
    this.lastSlideAt = 0;
    this.currentBgm = "";
  }

  async unlock() {
    this.play.unlock?.();
  }

  setMuted(muted) {
    this.muted = muted;
    this.play.setMuted?.(muted);
    if (muted) this.play.stopBgm?.();
    else if (this.musicOn) this.syncBgm(true);
  }

  startMusic() {
    this.musicOn = true;
    this.startedAt = this.now();
    this.syncBgm(true);
  }

  stopMusic() {
    this.musicOn = false;
    this.tense = false;
    this.rush = false;
    this.play.stopBgm?.();
    this.currentBgm = "";
  }

  setMood(hard, phase, fire = 0) {
    this.hard = hard;
    this.phase = phase;
    this.fire = Math.max(0, Math.min(1, fire));
    if (this.musicOn) this.syncBgm();
  }

  setRush(on) {
    this.rush = on;
    if (this.musicOn) this.syncBgm();
  }

  setBlades(count) {
    this.blades = count;
    if (this.musicOn) this.syncBgm();
  }

  sixteenth() {
    const bpm = (this.hard ? 126 : 112) + this.phase * 8 + (this.rush ? 14 : 0);
    return 60 / bpm / 4;
  }

  wait(lead) {
    if (!this.musicOn) return 0;
    const eighth = this.sixteenth() * 2;
    const elapsed = (this.now() - this.startedAt) / 1000;
    const target = elapsed + lead;
    const step = Math.round(elapsed / this.sixteenth());
    const base = step * this.sixteenth() + (step % 2) * 0;
    const next = base + Math.ceil((target - base) / eighth - 1e-6) * eighth;
    return Math.max(0, next - target);
  }

  blade(index, of, lands, pan, ult = false) {
    const delay = Math.max(0, lands) * 1000;
    const fire = () => {
      if (ult) this.sfx("blade-ult");
      else if (of <= 1) this.sfx("blade-1");
      else if (of === 2) this.sfx(index === 0 ? "blade-2a" : "blade-2b");
      else this.sfx(index === 0 ? "blade-3a" : index === of - 1 ? "blade-3c" : "blade-3b");
    };
    if (delay < 16) fire();
    else setTimeout(fire, delay);
  }

  duck() {}
  setTense(on) {
    this.tense = on;
    if (this.musicOn) this.syncBgm(true);
  }
  slide(speed) {
    if (speed < 0.14) return;
    const now = this.now();
    if (now - this.lastSlideAt < 55) return;
    this.lastSlideAt = now;
    this.sfx("slide");
  }
  warn(heavy = false) {
    this.sfx(heavy ? "warn-heavy" : "warn");
  }
  whoosh(strong = false) {
    this.sfx(strong ? "whoosh-strong" : "whoosh");
  }
  chopBoard(heavy = false) {
    this.sfx(heavy ? "chop-heavy" : "chop");
  }
  cut() {
    this.sfx("cut");
  }
  graze(streak = 1) {
    this.sfx("graze-" + Math.min(7, Math.max(1, streak)));
  }
  perfectJump() {
    this.sfx("perfect-jump");
  }
  jump() {
    this.sfx("jump");
  }
  land() {
    this.sfx("land");
  }
  phaseBell() {
    this.sfx("phase-bell");
  }
  laugh(big = false) {
    this.sfx(big ? "laugh-big" : "laugh");
  }
  blast() {
    this.sfx("blast");
  }
  rage() {
    this.sfx("rage");
  }
  bean(chain) {
    this.sfx("bean-" + Math.min(8, Math.max(1, chain)));
  }
  gold() {
    this.sfx("gold");
  }
  treat() {
    this.sfx("treat");
  }
  aromaFull() {
    this.sfx("aroma-full");
  }
  leap() {
    this.sfx("leap");
  }
  splat() {
    this.sfx("splat");
  }
  slap() {
    this.sfx("slap");
  }
  shieldBreak() {
    this.sfx("shield-break");
  }
  pinRoll() {
    this.sfx("pin-roll");
  }
  pinHit() {
    this.sfx("pin-hit");
  }
  lock() {
    this.sfx("lock");
  }
  taunt() {
    this.sfx("taunt");
  }
  star(index) {
    this.sfx("star-" + Math.min(2, Math.max(0, index)));
  }
  tap() {
    this.sfx("tap");
  }
  ember() {
    this.sfx("ember");
  }
  deflate() {
    this.sfx("deflate");
  }
  comboWarn() {
    this.sfx("combo-warn");
  }
  ultWarn() {
    this.setTense(true);
    this.sfx("ult-warn");
  }
  ultHit() {
    this.sfx("ult-hit");
    this.setTense(false);
  }
  smash() {
    this.sfx("smash");
  }
  kiss() {
    this.sfx("kiss");
  }
  fail() {
    this.stopMusic();
    this.sfx("fail");
  }
  win() {
    this.stopMusic();
    this.sfx("win");
  }

  bgmName() {
    if (this.tense) return "bgm-tense";
    const band = this.blades >= 8 ? 8 : this.blades >= 3 ? 3 : 0;
    return `bgm-${this.hard ? "hard" : "easy"}-p${Math.max(0, Math.min(2, this.phase))}${this.rush ? "-rush" : ""}-b${band}`;
  }

  syncBgm(force = false) {
    if (!this.musicOn || this.muted) return;
    const name = this.bgmName();
    if (!force && name === this.currentBgm) return;
    this.currentBgm = name;
    this.play.bgm(name);
  }

  sfx(name) {
    if (this.muted) return;
    this.play.sfx(name);
  }

  now() {
    return typeof performance !== "undefined" && performance.now ? performance.now() : Date.now();
  }
}
