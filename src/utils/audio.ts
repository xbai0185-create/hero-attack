import { FEEL_CONFIG } from './constants';

/**
 * 原生 Web Audio API 合成音效器（滤波白噪声 + 频率下潜振荡器）
 * 不依赖任何外部音频文件
 */
export class SynthAudio {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private pickupCombo = 0;
  private lastPickupT = 0;
  private lastHitT = 0;
  public muted = false;
  public volume = 1.0;

  public unlock(): void {
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AC) {
        this.ctx = new AC();
        const sampleCount = Math.floor(this.ctx.sampleRate * 0.5);
        this.noiseBuffer = this.ctx.createBuffer(1, sampleCount, this.ctx.sampleRate);
        const data = this.noiseBuffer.getChannelData(0);
        for (let i = 0; i < sampleCount; i++) {
          data[i] = Math.random() * 2 - 1;
        }
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    return this.muted;
  }

  public setMuted(val: boolean): void {
    this.muted = val;
  }

  public setVolume(val: number): void {
    this.volume = Math.max(0, Math.min(1, val));
  }

  private tone(freq: number, endFreq: number, dur: number, type: OscillatorType = 'sine', vol = 0.08): void {
    if (this.muted || !this.ctx || this.volume <= 0.001) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(28, endFreq), t + dur);
    }
    gain.gain.setValueAtTime(vol * FEEL_CONFIG.audio.masterVol * this.volume, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + dur);
  }

  private noiseBurst(
    dur: number,
    filterFreq: number,
    Q = 1.2,
    vol = 0.08,
    filterType: BiquadFilterType = 'bandpass'
  ): void {
    if (this.muted || !this.ctx || !this.noiseBuffer || this.volume <= 0.001) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(filterFreq, t);
    filter.frequency.exponentialRampToValueAtTime(Math.max(120, filterFreq * 0.38), t + dur);
    filter.Q.setValueAtTime(Q, t);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol * FEEL_CONFIG.audio.masterVol * this.volume, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(t);
    src.stop(t + dur);
  }

  public laser(): void {
    this.tone(780, 320, 0.065, 'triangle', 0.038);
  }

  public missile(): void {
    this.tone(260, 120, 0.11, 'sawtooth', 0.04);
  }

  public zap(): void {
    this.noiseBurst(0.04, 2900, 2.2, 0.045, 'bandpass');
    this.tone(1120, 420, 0.08, 'sawtooth', 0.032);
  }

  public hit(): void {
    const now = performance.now();
    if (now - this.lastHitT < 32) return;
    this.lastHitT = now;
    const a = FEEL_CONFIG.audio;
    const jitter = 0.92 + Math.random() * 0.16;
    this.noiseBurst(a.hitNoiseDur, a.hitFilterFreq * jitter, 1.5, 0.075, 'bandpass');
    this.tone(a.hitToneStart * jitter, a.hitToneEnd, 0.065, 'triangle', 0.07);
  }

  public crit(): void {
    const a = FEEL_CONFIG.audio;
    this.noiseBurst(a.hitNoiseDur * 1.35, a.hitFilterFreq * 1.35, 1.2, 0.1, 'bandpass');
    this.tone(420, 96, 0.09, 'triangle', 0.09);
    this.tone(980, 1320, 0.055, 'sine', 0.045);
  }

  public boom(): void {
    const a = FEEL_CONFIG.audio;
    this.noiseBurst(a.boomNoiseDur, a.boomFilterFreq, 0.9, 0.16, 'lowpass');
    this.tone(a.boomToneStart, a.boomToneEnd, 0.22, 'triangle', 0.13);
    this.tone(a.boomToneStart * 0.65, 28, 0.26, 'sine', 0.1);
  }

  public shield(): void {
    this.tone(620, 980, 0.09, 'sine', 0.06);
  }

  public hurt(): void {
    this.noiseBurst(0.11, 680, 0.9, 0.12, 'lowpass');
    this.tone(200, 62, 0.17, 'sawtooth', 0.085);
  }

  public pickup(): void {
    const now = performance.now();
    this.pickupCombo = now - this.lastPickupT < 350 ? Math.min(10, this.pickupCombo + 1) : 0;
    this.lastPickupT = now;
    const base = 560 + this.pickupCombo * 48;
    this.tone(base, base * 1.25, 0.065, 'sine', 0.055);
  }

  public buy(): void {
    this.tone(520, 780, 0.08, 'triangle', 0.07);
    window.setTimeout(() => this.tone(780, 1040, 0.1, 'sine', 0.06), 60);
  }

  public merge(): void {
    [523, 659, 784, 1046].forEach((f, i) => {
      window.setTimeout(() => this.tone(f, f * 1.05, 0.14, 'triangle', 0.08), i * 55);
    });
  }

  public waveEnd(): void {
    [440, 554, 659, 880].forEach((f, i) => {
      window.setTimeout(() => this.tone(f, f, 0.16, 'sine', 0.07), i * 80);
    });
  }

  /** 轻柔低音量的边界警报提示音（不刺耳） */
  public alarm(urgent = false): void {
    if (urgent) {
      this.tone(520, 460, 0.11, 'triangle', 0.042);
      window.setTimeout(() => this.tone(440, 380, 0.12, 'triangle', 0.036), 130);
    } else {
      this.tone(460, 420, 0.12, 'sine', 0.028);
    }
  }
}

export const sound = new SynthAudio();
