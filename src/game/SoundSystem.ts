// Procedural Web Audio API Synthesizer for Mini Life City
// Zero external audio files required - 100% resilient in browser

class SoundSystem {
  private ctx: AudioContext | null = null;
  private enabled: boolean = true;
  private vehicleVolume: number = 0.5;
  private engineOsc: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private engineRunning: boolean = false;
  private heliNoiseSrc: AudioBufferSourceNode | null = null;
  private heliTurbineOsc: OscillatorNode | null = null;
  private heliLfoOsc: OscillatorNode | null = null;
  private heliFilter: BiquadFilterNode | null = null;
  private heliGain: GainNode | null = null;
  private heliRunning: boolean = false;
  private rainSource: AudioBufferSourceNode | null = null;
  private rainGain: GainNode | null = null;
  private rainRunning: boolean = false;
  private rainStopTimer: number | null = null;
  private lastStepTime: number = 0;
  private lastBellTime: number = 0;

  private ensureContext(): AudioContext | null {
    if (!this.enabled) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public setEnabled(enabled: boolean) {
    this.enabled = enabled;
    if (!enabled) {
      this.stopEngine();
      this.stopHelicopterRotor();
      this.stopRainAmbience();
    }
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public setVehicleVolume(volume: number) {
    const clamped = Math.max(0, Math.min(1, Number.isFinite(volume) ? volume : 0.5));
    this.vehicleVolume = clamped;
    if (clamped <= 0.005) {
      if (this.engineRunning) this.stopEngine();
      if (this.heliRunning) this.stopHelicopterRotor();
    } else {
      if (this.engineRunning && this.ctx && this.engineGain) {
        this.engineGain.gain.setTargetAtTime(0.022 * clamped, this.ctx.currentTime, 0.08);
      }
      if (this.heliRunning && this.ctx && this.heliGain) {
        this.heliGain.gain.setTargetAtTime(0.055 * clamped, this.ctx.currentTime, 0.08);
      }
    }
  }

  public getVehicleVolume(): number {
    return this.vehicleVolume;
  }

  public updateRainAmbience(intensity: number) {
    if (!this.enabled || intensity <= 0.03) {
      if (this.rainRunning) {
        if (!this.enabled || intensity <= 0.008) {
          this.stopRainAmbience();
        } else if (this.ctx && this.rainGain) {
          const now = this.ctx.currentTime;
          this.rainGain.gain.cancelScheduledValues(now);
          this.rainGain.gain.setValueAtTime(this.rainGain.gain.value, now);
          this.rainGain.gain.linearRampToValueAtTime(0, now + 0.16);
          if (this.rainStopTimer === null) {
            this.rainStopTimer = window.setTimeout(() => {
              this.rainStopTimer = null;
              this.stopRainAmbience();
            }, 190);
          }
        } else {
          this.stopRainAmbience();
        }
      }
      return;
    }

    if (this.rainStopTimer !== null) {
      window.clearTimeout(this.rainStopTimer);
      this.rainStopTimer = null;
    }

    const ctx = this.ensureContext();
    if (!ctx) return;

    if (!this.rainRunning) {
      try {
        const bufLen = Math.floor(ctx.sampleRate * 2.0);
        const buf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
        const data = buf.getChannelData(0);
        let b0 = 0;
        let b1 = 0;
        for (let i = 0; i < bufLen; i++) {
          const white = Math.random() * 2 - 1;
          b0 = 0.99 * b0 + white * 0.055;
          b1 = 0.96 * b1 + white * 0.09;
          data[i] = (b0 + b1 + white * 0.14) * 0.65;
        }
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.loop = true;

        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(1050, ctx.currentTime);
        filter.Q.setValueAtTime(0.65, ctx.currentTime);

        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.0001, ctx.currentTime);

        src.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);
        src.start();

        this.rainSource = src;
        this.rainGain = gain;
        this.rainRunning = true;
      } catch {
        return;
      }
    }

    if (this.rainGain) {
      const target = Math.min(0.04, Math.max(0, intensity) * 0.036);
      this.rainGain.gain.setTargetAtTime(target, ctx.currentTime, 0.2);
    }
  }

  public stopRainAmbience() {
    if (this.rainStopTimer !== null) {
      window.clearTimeout(this.rainStopTimer);
      this.rainStopTimer = null;
    }
    if (this.rainGain && this.ctx) {
      try {
        const now = this.ctx.currentTime;
        this.rainGain.gain.cancelScheduledValues(now);
        this.rainGain.gain.setValueAtTime(0, now);
      } catch {
        // Ignore
      }
    }
    if (this.rainSource) {
      try {
        this.rainSource.stop();
        this.rainSource.disconnect();
      } catch {
        // Ignore
      }
      this.rainSource = null;
    }
    if (this.rainGain) {
      try {
        this.rainGain.disconnect();
      } catch {
        // Ignore
      }
      this.rainGain = null;
    }
    this.rainRunning = false;
  }

  public startEngine() {
    if (this.vehicleVolume <= 0.005) return;
    const ctx = this.ensureContext();
    if (!ctx || this.engineRunning) return;
    try {
      this.engineOsc = ctx.createOscillator();
      this.engineGain = ctx.createGain();
      this.engineOsc.type = 'sawtooth';
      this.engineOsc.frequency.setValueAtTime(52, ctx.currentTime);
      this.engineGain.gain.setValueAtTime(0.022 * this.vehicleVolume, ctx.currentTime);

      // Warm lowpass filter for smooth, gentle engine purr
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(205, ctx.currentTime);

      this.engineOsc.connect(filter);
      filter.connect(this.engineGain);
      this.engineGain.connect(ctx.destination);
      this.engineOsc.start();
      this.engineRunning = true;
    } catch {
      // Ignore audio errors
    }
  }

  public updateEngine(speedRatio: number, isBraking: boolean) {
    if (!this.enabled || this.vehicleVolume <= 0.005) {
      if (this.engineRunning) this.stopEngine();
      return;
    }
    if (!this.engineRunning) {
      this.startEngine();
    }
    if (this.ctx && this.engineOsc && this.engineGain) {
      const now = this.ctx.currentTime;
      const baseFreq = 50 + Math.abs(speedRatio) * 135;
      this.engineOsc.frequency.setTargetAtTime(baseFreq, now, 0.08);
      const targetGain = (0.022 + Math.min(Math.abs(speedRatio) * 0.036, 0.042)) * this.vehicleVolume;
      this.engineGain.gain.setTargetAtTime(targetGain, now, 0.08);

      if (isBraking && Math.abs(speedRatio) > 0.25) {
        this.playBrakeSqueal();
      }
    }
  }

  public stopEngine() {
    if (this.engineOsc) {
      try {
        this.engineOsc.stop();
        this.engineOsc.disconnect();
      } catch {
        // Ignore
      }
      this.engineOsc = null;
    }
    if (this.engineGain) {
      try {
        this.engineGain.disconnect();
      } catch {
        // Ignore
      }
      this.engineGain = null;
    }
    this.engineRunning = false;
  }

  public startHelicopterRotor() {
    if (this.vehicleVolume <= 0.005) return;
    const ctx = this.ensureContext();
    if (!ctx || this.heliRunning) return;
    try {
      const now = ctx.currentTime;
      // Filtered pink-ish rotor wash noise loop modulated by rhythmic LFO blade chop
      const bufLen = Math.floor(ctx.sampleRate * 1.5);
      const buf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
      const data = buf.getChannelData(0);
      let b0 = 0;
      let b1 = 0;
      for (let i = 0; i < bufLen; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.985 * b0 + w * 0.06;
        b1 = 0.93 * b1 + w * 0.11;
        data[i] = (b0 * 1.5 + b1 * 0.7 + w * 0.12) * 0.72;
      }

      const noiseSrc = ctx.createBufferSource();
      noiseSrc.buffer = buf;
      noiseSrc.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(195, now);
      filter.Q.setValueAtTime(1.4, now);

      const chopGain = ctx.createGain();
      chopGain.gain.setValueAtTime(0.62, now);

      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(7.5, now);
      const lfoDepth = ctx.createGain();
      lfoDepth.gain.setValueAtTime(0.36, now);
      lfo.connect(lfoDepth);
      lfoDepth.connect(chopGain.gain);

      // Smooth subtle twin-turbine whine layer
      const turbineOsc = ctx.createOscillator();
      turbineOsc.type = 'triangle';
      turbineOsc.frequency.setValueAtTime(210, now);
      const turbineGain = ctx.createGain();
      turbineGain.gain.setValueAtTime(0.08, now);

      const masterGain = ctx.createGain();
      masterGain.gain.setValueAtTime(0.001, now);
      masterGain.gain.linearRampToValueAtTime(0.048 * this.vehicleVolume, now + 0.35);

      noiseSrc.connect(filter);
      filter.connect(chopGain);
      chopGain.connect(masterGain);

      turbineOsc.connect(turbineGain);
      turbineGain.connect(masterGain);
      masterGain.connect(ctx.destination);

      noiseSrc.start(now);
      lfo.start(now);
      turbineOsc.start(now);

      this.heliNoiseSrc = noiseSrc;
      this.heliTurbineOsc = turbineOsc;
      this.heliLfoOsc = lfo;
      this.heliFilter = filter;
      this.heliGain = masterGain;
      this.heliRunning = true;
    } catch {
      // Ignore audio errors
    }
  }

  public updateHelicopterRotor(rpm: number, thrust: number) {
    if (!this.enabled || this.vehicleVolume <= 0.005) {
      if (this.heliRunning) this.stopHelicopterRotor();
      return;
    }
    if (!this.heliRunning) {
      this.startHelicopterRotor();
    }
    if (this.ctx && this.heliLfoOsc && this.heliFilter && this.heliGain && this.heliTurbineOsc) {
      const now = this.ctx.currentTime;
      const clampedRpm = Math.max(0.1, Math.min(1.2, rpm));
      const clampedThrust = Math.max(0, Math.min(1, thrust));
      // 4-blade chop cadence (~7-14 Hz) + turbine whine + collective wash
      this.heliLfoOsc.frequency.setTargetAtTime(5.5 + clampedRpm * 7.8 + clampedThrust * 2.0, now, 0.08);
      this.heliFilter.frequency.setTargetAtTime(160 + clampedRpm * 145 + clampedThrust * 120, now, 0.08);
      this.heliTurbineOsc.frequency.setTargetAtTime(165 + clampedRpm * 140 + clampedThrust * 45, now, 0.1);
      const targetVol = (0.025 + clampedRpm * 0.036 + clampedThrust * 0.024) * this.vehicleVolume;
      this.heliGain.gain.setTargetAtTime(targetVol, now, 0.08);
    }
  }

  public stopHelicopterRotor() {
    if (this.heliNoiseSrc) {
      try {
        this.heliNoiseSrc.stop();
        this.heliNoiseSrc.disconnect();
      } catch {
        // Ignore
      }
      this.heliNoiseSrc = null;
    }
    if (this.heliTurbineOsc) {
      try {
        this.heliTurbineOsc.stop();
        this.heliTurbineOsc.disconnect();
      } catch {
        // Ignore
      }
      this.heliTurbineOsc = null;
    }
    if (this.heliLfoOsc) {
      try {
        this.heliLfoOsc.stop();
        this.heliLfoOsc.disconnect();
      } catch {
        // Ignore
      }
      this.heliLfoOsc = null;
    }
    if (this.heliFilter) {
      try {
        this.heliFilter.disconnect();
      } catch {
        // Ignore
      }
      this.heliFilter = null;
    }
    if (this.heliGain) {
      try {
        this.heliGain.disconnect();
      } catch {
        // Ignore
      }
      this.heliGain = null;
    }
    this.heliRunning = false;
  }

  private lastBrakeTime = 0;
  public playBrakeSqueal() {
    if (this.vehicleVolume <= 0.005) return;
    const nowMs = performance.now();
    if (nowMs - this.lastBrakeTime < 350) return;
    this.lastBrakeTime = nowMs;

    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(920, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(640, ctx.currentTime + 0.16);
      gain.gain.setValueAtTime(0.018 * this.vehicleVolume, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0005, ctx.currentTime + 0.16);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.17);
    } catch {
      // Ignore
    }
  }

  public playThunder(distanceNorm = 0.45) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const dist = Math.max(0, Math.min(1, distanceNorm));
      const closeness = 1 - dist;
      const duration = 3.4 + dist * 1.4;
      const bufLen = Math.floor(ctx.sampleRate * duration);
      const buffer = ctx.createBuffer(1, bufLen, ctx.sampleRate);
      const data = buffer.getChannelData(0);

      // Rolling brown/pink thunder noise with natural echo swells
      let b0 = 0;
      let b1 = 0;
      const crackLen = 0.25 + closeness * 0.18;
      const swell1T = 0.65 + dist * 0.35;
      const swell2T = 1.55 + dist * 0.55;
      for (let i = 0; i < bufLen; i++) {
        const t = i / ctx.sampleRate;
        const white = Math.random() * 2 - 1;
        b0 = 0.985 * b0 + white * 0.06;
        b1 = 0.92 * b1 + white * 0.12;
        const noiseSample = b0 * 1.85 + b1 * 0.7 + white * (0.12 * closeness * Math.exp(-t * 3.8));

        // Initial sharp thunderclap + rolling atmospheric rumble echoes
        const attack = Math.min(1, t / (0.04 + dist * 0.14));
        const mainDecay = Math.exp(-t / (1.05 + dist * 0.75));
        const crackBoost = closeness * 0.75 * Math.exp(-Math.pow((t - 0.08) / crackLen, 2));
        const swell1 = 0.42 * Math.exp(-Math.pow((t - swell1T) / 0.42, 2));
        const swell2 = 0.28 * Math.exp(-Math.pow((t - swell2T) / 0.65, 2));
        const env = attack * (mainDecay + crackBoost + swell1 + swell2);
        data[i] = Math.max(-1, Math.min(1, noiseSample * env));
      }

      const src = ctx.createBufferSource();
      src.buffer = buffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      const startFreq = 260 + closeness * 420;
      filter.frequency.setValueAtTime(startFreq, now);
      filter.frequency.exponentialRampToValueAtTime(82, now + duration * 0.78);
      filter.Q.setValueAtTime(0.85, now);

      const gain = ctx.createGain();
      const peakGain = 0.13 + closeness * 0.14;
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(peakGain, now + 0.06 + dist * 0.12);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + duration);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      src.start(now);
      src.stop(now + duration + 0.05);

      // Deep sub-bass boom layer for authentic sky-rumble weight
      const subOsc = ctx.createOscillator();
      const subGain = ctx.createGain();
      subOsc.type = 'sine';
      subOsc.frequency.setValueAtTime(66 + closeness * 16, now);
      subOsc.frequency.exponentialRampToValueAtTime(32, now + 1.35);
      subGain.gain.setValueAtTime(0.001, now);
      subGain.gain.linearRampToValueAtTime(0.045 + closeness * 0.055, now + 0.08);
      subGain.gain.exponentialRampToValueAtTime(0.0005, now + 1.45);
      subOsc.connect(subGain);
      subGain.connect(ctx.destination);
      subOsc.start(now);
      subOsc.stop(now + 1.5);
    } catch {
      // Ignore audio errors
    }
  }

  public playFootstep(running: boolean) {
    const nowMs = performance.now();
    const interval = running ? 260 : 420;
    if (nowMs - this.lastStepTime < interval) return;
    this.lastStepTime = nowMs;

    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(running ? 135 : 105, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(45, ctx.currentTime + 0.06);
      gain.gain.setValueAtTime(0.03, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.06);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.07);
    } catch {
      // Ignore
    }
  }

  public playJump() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(180, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(420, ctx.currentTime + 0.18);
      gain.gain.setValueAtTime(0.06, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.19);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.2);
    } catch {
      // Ignore
    }
  }

  public playSplash() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const bufferSize = ctx.sampleRate * 0.22;
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.07));
      }
      const noise = ctx.createBufferSource();
      noise.buffer = buffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(650, ctx.currentTime);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.12, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.005, ctx.currentTime + 0.22);

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      noise.start();
    } catch {
      // Ignore
    }
  }

  public playFishBite() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      for (let i = 0; i < 2; i++) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(580 + i * 220, now + i * 0.1);
        gain.gain.setValueAtTime(0.09, now + i * 0.1);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.1 + 0.09);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + i * 0.1);
        osc.stop(now + i * 0.1 + 0.1);
      }
    } catch {
      // Ignore
    }
  }

  public playReelClick(tensionNorm = 0.4) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const baseFreq = 680 + Math.min(1, Math.max(0, tensionNorm)) * 520;
      osc.frequency.setValueAtTime(baseFreq, now);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.55, now + 0.032);
      gain.gain.setValueAtTime(0.055, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.036);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.04);
    } catch {
      // Ignore
    }
  }

  public playMissionComplete() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const notes = [523.25, 659.25, 783.99, 1046.5]; // C5, E5, G5, C6
      const now = ctx.currentTime;
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now + idx * 0.09);
        gain.gain.setValueAtTime(0.08, now + idx * 0.09);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.09 + 0.28);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.09);
        osc.stop(now + idx * 0.09 + 0.3);
      });
    } catch {
      // Ignore
    }
  }

  public playCashRegister() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      [880, 1318.5].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + i * 0.07);
        gain.gain.setValueAtTime(0.07, now + i * 0.07);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.07 + 0.18);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + i * 0.07);
        osc.stop(now + i * 0.07 + 0.2);
      });
    } catch {
      // Ignore
    }
  }

  public playRailwayBell() {
    const nowMs = performance.now();
    if (nowMs - this.lastBellTime < 550) return;
    this.lastBellTime = nowMs;

    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(980, ctx.currentTime);
      gain.gain.setValueAtTime(0.045, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.26);
    } catch {
      // Ignore
    }
  }

  public playTrainHorn() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      [311.13, 392.0].forEach((freq) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, now);

        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(600, now);

        gain.gain.setValueAtTime(0.04, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.65);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.66);
      });
    } catch {
      // Ignore
    }
  }

  public playBikeBell() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      [0, 0.13].forEach((offset) => {
        [1568, 3136].forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, now + offset);
          gain.gain.setValueAtTime(idx === 0 ? 0.065 : 0.025, now + offset);
          gain.gain.exponentialRampToValueAtTime(0.0008, now + offset + 0.24);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now + offset);
          osc.stop(now + offset + 0.25);
        });
      });
    } catch {
      // Ignore
    }
  }

  public playWakeUpChime() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const notes = [392.0, 493.88, 587.33, 783.99]; // Warm G major morning arpeggio
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + i * 0.14);
        gain.gain.setValueAtTime(0.065, now + i * 0.14);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.14 + 0.45);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + i * 0.14);
        osc.stop(now + i * 0.14 + 0.48);
      });
    } catch {
      // Ignore
    }
  }
}

export const soundSystem = new SoundSystem();

