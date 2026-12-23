/**
 * Lightweight procedural Web Audio synthesizer for cartoon brawler SFX + looping battle rhythm.
 * Original sounds, zero external audio assets required.
 */
export class AudioSystem {
  private ctx: AudioContext | null = null;
  private muted = false;
  private musicEnabled = true;
  private sfxEnabled = true;
  private musicTimer: number | null = null;
  private beatIndex = 0;
  private musicFast = false;
  private ambience: { source: AudioBufferSourceNode; gain: GainNode } | null = null;
  private pendingTimeouts = new Set<number>();

  public unlock(): void {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    this.startMusic();
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.ambience && this.ctx) {
      this.ambience.gain.gain.setTargetAtTime(
        muted || !this.musicEnabled ? 0 : 0.05,
        this.ctx.currentTime,
        0.15,
      );
    }
  }

  public setMusicEnabled(enabled: boolean): void {
    this.musicEnabled = enabled;
    if (this.ambience && this.ctx) {
      this.ambience.gain.gain.setTargetAtTime(
        enabled && !this.muted ? 0.05 : 0,
        this.ctx.currentTime,
        0.15,
      );
    }
  }

  public setSfxEnabled(enabled: boolean): void {
    this.sfxEnabled = enabled;
  }

  /** Stop music and suspend audio while the tab is hidden; resume on return. */
  public setPageHidden(hidden: boolean): void {
    if (hidden) {
      if (this.musicTimer !== null) {
        clearInterval(this.musicTimer);
        this.musicTimer = null;
      }
      if (this.ctx && this.ctx.state === 'running') {
        void this.ctx.suspend().catch(() => {});
      }
    } else if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      this.startMusic();
    }
  }

  public get isMusicEnabled(): boolean {
    return this.musicEnabled && !this.muted;
  }

  public get isSfxEnabled(): boolean {
    return this.sfxEnabled && !this.muted;
  }

  // DECISION: voyage wind/wave ambience is generated from a looping brown-noise buffer, no external audio files.
  /** Procedural wind + wave ambience for the voyage sequence. */
  public setVoyageAmbience(active: boolean): void {
    if (active) {
      if (this.ambience) return;
      if (!this.ctx) return;
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      const ctx = this.ctx;
      const length = Math.floor(ctx.sampleRate * 2.5);
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      let last = 0;
      for (let i = 0; i < length; i++) {
        // Brown-ish noise: soft waves plus wind hiss
        const white = Math.random() * 2 - 1;
        last = (last + 0.02 * white) / 1.02;
        data[i] = last * 3.2 + white * 0.08;
      }
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 520;
      const gain = ctx.createGain();
      gain.gain.value = this.muted || !this.musicEnabled ? 0 : 0.05;
      source.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      source.start();
      this.ambience = { source, gain };
    } else if (this.ambience) {
      try {
        this.ambience.source.stop();
      } catch {
        // already stopped
      }
      this.ambience.source.disconnect();
      this.ambience.gain.disconnect();
      this.ambience = null;
    }
  }

  public get isMuted(): boolean {
    return this.muted;
  }

  public dispose(): void {
    if (this.musicTimer !== null) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
    for (const id of this.pendingTimeouts) window.clearTimeout(id);
    this.pendingTimeouts.clear();
    this.setVoyageAmbience(false);
    if (this.ctx) {
      try {
        void this.ctx.close().catch(() => {});
      } catch {
        // Context already closed
      }
      this.ctx = null;
    }
  }

  public setMusicFast(fast: boolean): void {
    if (this.musicFast === fast) return;
    this.musicFast = fast;
    if (this.musicTimer !== null) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
      this.startMusic();
    }
  }

  private schedule(fn: () => void, ms: number): void {
    if (!this.ctx) return;
    const id = window.setTimeout(() => {
      this.pendingTimeouts.delete(id);
      fn();
    }, ms);
    this.pendingTimeouts.add(id);
  }

  private startMusic(): void {
    if (this.musicTimer !== null || !this.ctx) return;
    const stepMs = this.musicFast ? 155 : 210;
    const bassLine = [110, 0, 110, 130.8, 146.8, 0, 130.8, 98];
    const leadLine = [220, 261.6, 293.7, 329.6, 392, 329.6, 293.7, 261.6];

    this.musicTimer = window.setInterval(() => {
      if (this.muted || !this.musicEnabled || !this.ctx || this.ctx.state !== 'running') return;
      const idx = this.beatIndex % 8;
      // Subtle drum kick on even beats
      if (idx % 2 === 0) {
        this.sweep(125, 42, 0.085, 'sine', 0.045);
      } else {
        this.sweep(240, 110, 0.045, 'triangle', 0.022);
      }
      const bass = bassLine[idx];
      if (bass > 0) {
        this.tone(bass, 0.12, 'triangle', 0.028);
      }
      if (idx % 2 === 1 && this.musicFast) {
        this.tone(leadLine[idx], 0.09, 'square', 0.014);
      }
      this.beatIndex += 1;
    }, stepMs);
  }

  public playStretch(): void {
    this.sweep(190, 520, 0.11, 'triangle', 0.12);
  }

  public playGatlingTick(): void {
    this.sweep(280 + Math.random() * 140, 120, 0.055, 'sawtooth', 0.06);
  }

  public playBazookaCharge(): void {
    this.sweep(140, 380, 0.28, 'sine', 0.11);
  }

  public playBazookaBoom(): void {
    this.sweep(260, 52, 0.24, 'square', 0.14);
    this.sweep(180, 40, 0.3, 'triangle', 0.18);
  }

  public playHit(heavy = false): void {
    this.sweep(heavy ? 180 : 260, 65, heavy ? 0.16 : 0.09, 'sawtooth', heavy ? 0.18 : 0.12);
  }

  public playShieldClang(): void {
    this.tone(860, 0.14, 'triangle', 0.11);
    this.tone(1290, 0.1, 'sine', 0.08);
  }

  public playShieldBreak(): void {
    this.sweep(920, 140, 0.26, 'sawtooth', 0.15);
    this.sweep(520, 90, 0.22, 'square', 0.1);
  }

  public playDash(): void {
    this.sweep(420, 180, 0.1, 'triangle', 0.07);
  }

  public playPerfectDodge(): void {
    this.tone(660, 0.08, 'sine', 0.12);
    this.schedule(() => this.tone(990, 0.16, 'triangle', 0.14), 60);
  }

  public playBalloon(): void {
    this.sweep(150, 340, 0.14, 'sine', 0.13);
  }

  public playReflect(): void {
    this.sweep(340, 980, 0.14, 'triangle', 0.15);
  }

  public playSeastone(): void {
    this.sweep(520, 120, 0.22, 'square', 0.12);
  }

  public playKnifeThrow(): void {
    this.sweep(720, 340, 0.09, 'sine', 0.07);
  }

  public playCannonFire(): void {
    this.sweep(170, 38, 0.28, 'sawtooth', 0.17);
  }

  public playKo(): void {
    this.sweep(520, 980, 0.14, 'triangle', 0.12);
    this.schedule(() => this.sweep(660, 1320, 0.22, 'triangle', 0.12), 70);
  }

  public playMeatPickup(): void {
    this.tone(523, 0.08, 'triangle', 0.12);
    this.schedule(() => this.tone(659, 0.08, 'triangle', 0.12), 65);
    this.schedule(() => this.tone(784, 0.14, 'triangle', 0.14), 130);
  }

  public playPlayerHurt(): void {
    this.sweep(210, 82, 0.16, 'sawtooth', 0.13);
  }

  public playHakiBurst(): void {
    this.sweep(120, 480, 0.18, 'sawtooth', 0.12);
    this.sweep(480, 62, 0.42, 'triangle', 0.18);
  }

  public playBossPhase(): void {
    this.sweep(220, 95, 0.35, 'sawtooth', 0.14);
    this.schedule(() => this.sweep(330, 110, 0.35, 'sawtooth', 0.12), 140);
  }

  public playGearSwitch(gear: 1 | 2 | 3 | 4 | 5): void {
    if (gear === 1) {
      this.sweep(360, 220, 0.14, 'triangle', 0.1);
    } else if (gear === 2) {
      this.sweep(240, 620, 0.22, 'sawtooth', 0.11);
    } else if (gear === 3) {
      this.sweep(160, 90, 0.28, 'triangle', 0.15);
    } else if (gear === 4) {
      this.sweep(140, 520, 0.2, 'sawtooth', 0.13);
      this.schedule(() => this.sweep(520, 180, 0.22, 'triangle', 0.13), 120);
    } else {
      this.tone(523, 0.09, 'triangle', 0.12);
      this.schedule(() => this.tone(659, 0.09, 'triangle', 0.12), 80);
      this.schedule(() => this.tone(1046, 0.22, 'sine', 0.15), 160);
    }
  }

  public playRocket(): void {
    this.sweep(220, 780, 0.18, 'triangle', 0.12);
  }

  private sweep(
    fromHz: number,
    toHz: number,
    duration: number,
    type: OscillatorType,
    volume: number,
  ): void {
    if (this.muted || !this.sfxEnabled || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(fromHz, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, toHz), now + duration);

    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.01);
  }

  private tone(
    hz: number,
    duration: number,
    type: OscillatorType,
    volume: number,
  ): void {
    if (this.muted || !this.sfxEnabled || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(hz, now);

    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.01);
  }
}
