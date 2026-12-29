import type { MusicTrack, SfxId, SoundEngineApi } from './soundTypes';

interface EngineSettings {
  masterVolume: number;
  musicEnabled: boolean;
  sfxEnabled: boolean;
  muted: boolean;
}

interface MusicTrackRecipe {
  tempoMs: number;
  droneFreqs: number[];
  droneCutoff: number;
  droneGain: number;
  chordRoots: number[][];
  arpIntervals: number[];
  arpWave: OscillatorType;
  arpGain: number;
  arpCutoff: number;
  arpDuration: number;
  drumSteps: number[]; // beat indices in 8-step bar where drum hits
  drumGain: number;
  choirGain: number;
  bellChance: number;
}

const TRACK_RECIPES: Record<Exclude<MusicTrack, 'none'>, MusicTrackRecipe> = {
  // Deep brooding obsidian menu theme in D minor / Phrygian tint
  menu: {
    tempoMs: 1450,
    droneFreqs: [55, 73.42, 110],
    droneCutoff: 240,
    droneGain: 0.16,
    chordRoots: [
      [146.83, 220, 261.63, 329.63], // Dm9-ish
      [116.54, 174.61, 220, 293.66], // Bbmaj7
      [110, 164.81, 220, 261.63],    // Am7
      [130.81, 196, 261.63, 293.66], // Csus2
    ],
    arpIntervals: [0, 2, 1, 3, 2, 0, 3, 1],
    arpWave: 'triangle',
    arpGain: 0.085,
    arpCutoff: 1100,
    arpDuration: 2.3,
    drumSteps: [0],
    drumGain: 0.14,
    choirGain: 0.06,
    bellChance: 0.25,
  },
  // Atmospheric exploration theme in D Dorian
  map: {
    tempoMs: 1100,
    droneFreqs: [73.42, 110],
    droneCutoff: 300,
    droneGain: 0.11,
    chordRoots: [
      [146.83, 220, 261.63, 349.23], // Dm7
      [196, 246.94, 293.66, 392],    // G
      [130.81, 196, 246.94, 329.63], // Cmaj7
      [110, 164.81, 220, 329.63],    // Am
    ],
    arpIntervals: [0, 1, 2, 3, 2, 1, 0, 2],
    arpWave: 'triangle',
    arpGain: 0.08,
    arpCutoff: 1400,
    arpDuration: 1.7,
    drumSteps: [0, 4],
    drumGain: 0.075,
    choirGain: 0.035,
    bellChance: 0.18,
  },
  // Solemn torchlit cathedral & forge fortress theme in A minor / D minor
  citadel: {
    tempoMs: 1300,
    droneFreqs: [55, 82.41, 110],
    droneCutoff: 290,
    droneGain: 0.14,
    chordRoots: [
      [146.83, 174.61, 220, 293.66], // Dm
      [130.81, 164.81, 196, 261.63], // C
      [116.54, 146.83, 174.61, 233.08], // Bb
      [110, 138.59, 164.81, 220],    // A (harmonic pull)
    ],
    arpIntervals: [0, 3, 1, 2, 0, 2, 3, 1],
    arpWave: 'sine',
    arpGain: 0.11,
    arpCutoff: 1650,
    arpDuration: 2.6,
    drumSteps: [],
    drumGain: 0,
    choirGain: 0.075,
    bellChance: 0.45,
  },
  // Driving war-drum & dark brass-drone combat theme in D Phrygian
  combat: {
    tempoMs: 420,
    droneFreqs: [36.71, 73.42, 110],
    droneCutoff: 340,
    droneGain: 0.18,
    chordRoots: [
      [146.83, 155.56, 220, 293.66], // D phrygian tension
      [116.54, 174.61, 220, 233.08], // Bb
      [130.81, 155.56, 196, 261.63], // Cm
      [110, 164.81, 220, 233.08],    // A b9
    ],
    arpIntervals: [0, 0, 2, 1, 3, 2, 1, 0],
    arpWave: 'sawtooth',
    arpGain: 0.065,
    arpCutoff: 950,
    arpDuration: 0.55,
    drumSteps: [0, 2, 3, 4, 6],
    drumGain: 0.24,
    choirGain: 0.045,
    bellChance: 0.12,
  },
};

type AudioContextCtor = typeof AudioContext;

function resolveAudioContextCtor(): AudioContextCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    AudioContext?: AudioContextCtor;
    webkitAudioContext?: AudioContextCtor;
  };
  return win.AudioContext ?? win.webkitAudioContext ?? null;
}

class ProceduralSoundEngine implements SoundEngineApi {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private reverbGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private activeTrack: MusicTrack = 'none';
  private pendingTrack: MusicTrack = 'none';
  private stepTimer: number | null = null;
  private stepIndex = 0;

  private activeDroneGroup: {
    gain: GainNode;
    oscs: OscillatorNode[];
    lfo?: OscillatorNode;
  } | null = null;

  private settings: EngineSettings = {
    masterVolume: 0.7,
    musicEnabled: true,
    sfxEnabled: true,
    muted: false,
  };

  private ensureContext(): AudioContext | null {
    if (this.ctx) return this.ctx;
    const Ctor = resolveAudioContextCtor();
    if (!Ctor) return null;

    try {
      const ctx = new Ctor();
      const master = ctx.createGain();
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -16;
      compressor.knee.value = 18;
      compressor.ratio.value = 4;
      compressor.attack.value = 0.01;
      compressor.release.value = 0.18;

      const musicBus = ctx.createGain();
      const sfxBus = ctx.createGain();

      // Procedural dark stone hall impulse response for atmospheric depth
      const convolver = ctx.createConvolver();
      convolver.buffer = this.buildHallImpulse(ctx, 2.4, 2.8);
      const reverbGain = ctx.createGain();
      reverbGain.gain.value = 0.34;

      musicBus.connect(master);
      musicBus.connect(convolver);
      sfxBus.connect(master);
      sfxBus.connect(convolver);
      convolver.connect(reverbGain);
      reverbGain.connect(master);

      master.connect(compressor);
      compressor.connect(ctx.destination);

      this.ctx = ctx;
      this.masterGain = master;
      this.musicBus = musicBus;
      this.sfxBus = sfxBus;
      this.reverbGain = reverbGain;
      this.noiseBuffer = this.buildNoiseBuffer(ctx, 2.0);

      this.syncBusGains(true);
      return ctx;
    } catch {
      return null;
    }
  }

  private buildHallImpulse(
    ctx: AudioContext,
    durationSec: number,
    decay: number,
  ): AudioBuffer {
    const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
    const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch += 1) {
      const data = impulse.getChannelData(ch);
      for (let i = 0; i < length; i += 1) {
        const envelope = Math.pow(1 - i / length, decay);
        data[i] = (Math.random() * 2 - 1) * envelope * 0.5;
      }
    }
    return impulse;
  }

  private buildNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
    const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i += 1) {
      const white = Math.random() * 2 - 1;
      // Blend white and slightly darkened noise for richer fire & steel textures
      last = (last + 0.14 * white) / 1.14;
      data[i] = white * 0.65 + last * 1.1;
    }
    return buffer;
  }

  private syncBusGains(immediate = false): void {
    if (!this.ctx || !this.masterGain || !this.musicBus || !this.sfxBus) return;
    const now = this.ctx.currentTime;
    const tau = immediate ? 0.01 : 0.12;
    const clampedVol = Math.max(0, Math.min(1, this.settings.masterVolume));
    const effectiveMaster = this.settings.muted ? 0 : clampedVol;
    const musicTarget = this.settings.musicEnabled ? 0.36 : 0;
    const sfxTarget = this.settings.sfxEnabled ? 0.85 : 0;

    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setTargetAtTime(effectiveMaster, now, tau);
    this.musicBus.gain.cancelScheduledValues(now);
    this.musicBus.gain.setTargetAtTime(musicTarget, now, immediate ? 0.01 : 0.2);
    this.sfxBus.gain.cancelScheduledValues(now);
    this.sfxBus.gain.setTargetAtTime(sfxTarget, now, tau);
    if (this.reverbGain) {
      this.reverbGain.gain.setTargetAtTime(
        this.settings.musicEnabled || this.settings.sfxEnabled ? 0.32 : 0,
        now,
        tau,
      );
    }
  }

  public unlock(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {
        // Autoplay policy may still block until a trusted gesture
      });
    }
    if (this.pendingTrack !== this.activeTrack) {
      this.startTrack(this.pendingTrack);
    } else if (this.activeTrack !== 'none' && !this.activeDroneGroup) {
      this.startTrack(this.activeTrack);
    }
  }

  public applySettings(opts: {
    masterVolume: number;
    musicEnabled: boolean;
    sfxEnabled: boolean;
    muted: boolean;
  }): void {
    const wasMusicEnabled = this.settings.musicEnabled;
    this.settings = { ...opts };
    this.syncBusGains(false);

    if (!opts.musicEnabled || opts.muted) {
      this.stopMusicLoop();
    } else if (!wasMusicEnabled && this.pendingTrack !== 'none' && this.ctx) {
      this.startTrack(this.pendingTrack);
    }
  }

  public setMusic(track: MusicTrack): void {
    this.pendingTrack = track;
    if (!this.ctx) {
      // Wait for unlock() before creating AudioContext on autoplay-strict browsers
      this.activeTrack = track;
      return;
    }
    if (track === this.activeTrack && this.activeDroneGroup && this.stepTimer !== null) {
      return;
    }
    this.startTrack(track);
  }

  private stopMusicLoop(): void {
    if (this.stepTimer !== null && typeof window !== 'undefined') {
      window.clearInterval(this.stepTimer);
      this.stepTimer = null;
    }
    if (this.activeDroneGroup && this.ctx) {
      const group = this.activeDroneGroup;
      this.activeDroneGroup = null;
      const now = this.ctx.currentTime;
      group.gain.gain.cancelScheduledValues(now);
      group.gain.gain.setValueAtTime(Math.max(group.gain.gain.value, 0.0001), now);
      group.gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.65);
      const stopAt = now + 0.72;
      for (const osc of group.oscs) {
        try {
          osc.stop(stopAt);
        } catch {
          // ignore already stopped
        }
      }
      if (group.lfo) {
        try {
          group.lfo.stop(stopAt);
        } catch {
          // ignore already stopped
        }
      }
    }
  }

  private startTrack(track: MusicTrack): void {
    this.activeTrack = track;
    this.stopMusicLoop();

    if (track === 'none') return;
    if (!this.settings.musicEnabled || this.settings.muted) return;
    const ctx = this.ctx;
    const musicBus = this.musicBus;
    if (!ctx || !musicBus) return;

    const recipe = TRACK_RECIPES[track];
    const now = ctx.currentTime;

    // 1. Filtered atmospheric drone pad
    const droneGain = ctx.createGain();
    droneGain.gain.setValueAtTime(0.0001, now);
    droneGain.gain.exponentialRampToValueAtTime(recipe.droneGain, now + 1.15);

    const droneFilter = ctx.createBiquadFilter();
    droneFilter.type = 'lowpass';
    droneFilter.frequency.setValueAtTime(recipe.droneCutoff, now);
    droneFilter.Q.value = 1.6;

    const lfo = ctx.createOscillator();
    const lfoDepth = ctx.createGain();
    lfo.type = 'sine';
    lfo.frequency.value = track === 'combat' ? 0.35 : 0.11;
    lfoDepth.gain.value = recipe.droneCutoff * 0.3;
    lfo.connect(lfoDepth);
    lfoDepth.connect(droneFilter.frequency);
    lfo.start(now);

    const oscs: OscillatorNode[] = [];
    recipe.droneFreqs.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      osc.type = idx === 0 ? 'sawtooth' : 'triangle';
      osc.frequency.value = freq;
      osc.detune.value = idx % 2 === 0 ? -5 : 6;
      const g = ctx.createGain();
      g.gain.value = idx === 0 ? 0.42 : 0.28;
      osc.connect(g);
      g.connect(droneFilter);
      osc.start(now);
      oscs.push(osc);
    });

    droneFilter.connect(droneGain);
    droneGain.connect(musicBus);
    this.activeDroneGroup = { gain: droneGain, oscs, lfo };

    // 2. Step sequencer for arpeggio, choir swells, bells, and war drums
    this.stepIndex = 0;
    const playStep = () => {
      if (!this.ctx || !this.musicBus || this.activeTrack !== track) return;
      if (!this.settings.musicEnabled || this.settings.muted) return;
      if (this.ctx.state !== 'running') return;

      const t = this.ctx.currentTime + 0.02;
      const chordIdx = Math.floor(this.stepIndex / 8) % recipe.chordRoots.length;
      const chord = recipe.chordRoots[chordIdx];
      const beat = this.stepIndex % 8;

      // Plucked dark harp / synth arpeggio
      const noteIdx = recipe.arpIntervals[beat] % chord.length;
      const freq = chord[noteIdx] * (beat === 4 && track === 'citadel' ? 2 : 1);
      this.triggerMusicPluck(
        t,
        freq,
        recipe.arpWave,
        recipe.arpGain,
        recipe.arpCutoff,
        recipe.arpDuration,
      );

      // Slow ethereal choir pad swell at the start of each bar
      if (beat === 0 && recipe.choirGain > 0) {
        for (let i = 0; i < Math.min(3, chord.length); i += 1) {
          this.triggerChoirSwell(
            t,
            chord[i] * 2,
            recipe.choirGain / 3,
            (recipe.tempoMs * 7.5) / 1000,
          );
        }
      }

      // Occasional distant obsidian chime / cathedral bell
      if (beat === 0 && Math.random() < recipe.bellChance) {
        this.triggerBell(t, chord[chord.length - 1] * 2, 0.045, 3.4);
      }

      // War drum pulse (prominent in combat, subtle distant heartbeat in menu/map)
      if (recipe.drumSteps.includes(beat) && recipe.drumGain > 0) {
        const accent = beat === 0 ? 1.0 : beat === 4 ? 0.8 : 0.58;
        this.triggerWarDrum(t, recipe.drumGain * accent, beat === 3 ? 82 : 58);
      }

      this.stepIndex += 1;
    };

    playStep();
    if (typeof window !== 'undefined') {
      this.stepTimer = window.setInterval(playStep, recipe.tempoMs);
    }
  }

  private triggerMusicPluck(
    startTime: number,
    freq: number,
    wave: OscillatorType,
    peakGain: number,
    cutoff: number,
    duration: number,
  ): void {
    const ctx = this.ctx;
    const out = this.musicBus;
    if (!ctx || !out) return;

    const osc = ctx.createOscillator();
    osc.type = wave;
    osc.frequency.setValueAtTime(freq, startTime);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoff * 1.4, startTime);
    filter.frequency.exponentialRampToValueAtTime(Math.max(180, cutoff * 0.35), startTime + duration);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(peakGain, startTime + 0.045);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(filter);
    filter.connect(env);
    env.connect(out);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.05);
  }

  private triggerChoirSwell(
    startTime: number,
    freq: number,
    peakGain: number,
    duration: number,
  ): void {
    const ctx = this.ctx;
    const out = this.musicBus;
    if (!ctx || !out) return;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, startTime);
    osc.detune.value = (Math.random() - 0.5) * 10;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = Math.min(1400, freq * 1.6);
    filter.Q.value = 1.2;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(peakGain, startTime + duration * 0.42);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(filter);
    filter.connect(env);
    env.connect(out);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.05);
  }

  private triggerBell(
    startTime: number,
    freq: number,
    peakGain: number,
    duration: number,
  ): void {
    const ctx = this.ctx;
    const out = this.musicBus;
    if (!ctx || !out) return;

    const ratios = [1, 2.01, 2.98];
    ratios.forEach((ratio, idx) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq * ratio, startTime);

      const env = ctx.createGain();
      const g = peakGain / (idx + 1);
      env.gain.setValueAtTime(0.0001, startTime);
      env.gain.linearRampToValueAtTime(g, startTime + 0.015);
      env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration / (idx + 1));

      osc.connect(env);
      env.connect(out);
      osc.start(startTime);
      osc.stop(startTime + duration + 0.05);
    });
  }

  private triggerWarDrum(startTime: number, peakGain: number, baseFreq: number): void {
    const ctx = this.ctx;
    const out = this.musicBus;
    if (!ctx || !out) return;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(baseFreq * 1.9, startTime);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.65, startTime + 0.22);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(peakGain, startTime + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.36);

    osc.connect(env);
    env.connect(out);
    osc.start(startTime);
    osc.stop(startTime + 0.4);

    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 320;
      const nEnv = ctx.createGain();
      nEnv.gain.setValueAtTime(peakGain * 0.26, startTime);
      nEnv.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.14);
      src.connect(filter);
      filter.connect(nEnv);
      nEnv.connect(out);
      src.start(startTime);
      src.stop(startTime + 0.16);
    }
  }

  public playSfx(sfx: SfxId): void {
    if (!this.settings.sfxEnabled || this.settings.muted) return;
    const ctx = this.ensureContext();
    const out = this.sfxBus;
    if (!ctx || !out) return;

    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }

    const t = ctx.currentTime + 0.005;

    switch (sfx) {
      case 'click':
        this.sfxClick(ctx, out, t);
        break;
      case 'march':
        this.sfxMarch(ctx, out, t);
        break;
      case 'build':
        this.sfxBuild(ctx, out, t);
        break;
      case 'recruit':
        this.sfxRecruit(ctx, out, t);
        break;
      case 'sword':
        this.sfxSword(ctx, out, t);
        break;
      case 'arrow':
        this.sfxArrow(ctx, out, t);
        break;
      case 'fire_spell':
        this.sfxFireSpell(ctx, out, t);
        break;
      case 'dragon_breath':
        this.sfxDragonBreath(ctx, out, t);
        break;
      case 'heal':
        this.sfxHeal(ctx, out, t);
        break;
      case 'hit':
        this.sfxHit(ctx, out, t);
        break;
      case 'victory':
        this.sfxVictory(ctx, out, t);
        break;
      case 'defeat':
        this.sfxDefeat(ctx, out, t);
        break;
      case 'legendary_loot':
        this.sfxLegendaryLoot(ctx, out, t);
        break;
      case 'level_up':
        this.sfxLevelUp(ctx, out, t);
        break;
    }
  }

  private playTone(
    ctx: AudioContext,
    out: AudioNode,
    startTime: number,
    freqStart: number,
    freqEnd: number,
    duration: number,
    wave: OscillatorType,
    gainPeak: number,
    filterCutoff?: number,
  ): void {
    const osc = ctx.createOscillator();
    osc.type = wave;
    osc.frequency.setValueAtTime(freqStart, startTime);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), startTime + duration);
    }

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(gainPeak, startTime + Math.min(0.025, duration * 0.2));
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    if (filterCutoff) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.setValueAtTime(filterCutoff, startTime);
      osc.connect(f);
      f.connect(env);
    } else {
      osc.connect(env);
    }
    env.connect(out);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.03);
  }

  private playNoise(
    ctx: AudioContext,
    out: AudioNode,
    startTime: number,
    duration: number,
    filterType: BiquadFilterType,
    freqStart: number,
    freqEnd: number,
    q: number,
    gainPeak: number,
  ): void {
    if (!this.noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(Math.max(40, freqStart), startTime);
    if (freqEnd !== freqStart) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), startTime + duration);
    }

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(gainPeak, startTime + Math.min(0.03, duration * 0.18));
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    src.connect(filter);
    filter.connect(env);
    env.connect(out);
    src.start(startTime);
    src.stop(startTime + duration + 0.04);
  }

  private sfxClick(ctx: AudioContext, out: AudioNode, t: number): void {
    this.playTone(ctx, out, t, 520, 290, 0.055, 'triangle', 0.18, 1600);
    this.playTone(ctx, out, t, 1480, 920, 0.025, 'sine', 0.07);
  }

  private sfxMarch(ctx: AudioContext, out: AudioNode, t: number): void {
    [0, 0.13].forEach((offset, idx) => {
      const f = idx === 0 ? 115 : 98;
      this.playTone(ctx, out, t + offset, f, 44, 0.11, 'sine', 0.24);
      this.playNoise(ctx, out, t + offset, 0.09, 'bandpass', 620, 340, 1.4, 0.14);
    });
  }

  private sfxBuild(ctx: AudioContext, out: AudioNode, t: number): void {
    // Stone drop + anvil strike + warm gold chord
    this.playTone(ctx, out, t, 130, 48, 0.25, 'sine', 0.34);
    this.playNoise(ctx, out, t, 0.18, 'lowpass', 720, 220, 1.2, 0.22);
    this.playTone(ctx, out, t + 0.12, 660, 650, 0.28, 'triangle', 0.14);
    this.playTone(ctx, out, t + 0.12, 1320, 1290, 0.24, 'sine', 0.08);
    this.playTone(ctx, out, t + 0.24, 293.66, 293.66, 0.55, 'triangle', 0.14, 1400);
    this.playTone(ctx, out, t + 0.3, 440, 440, 0.5, 'triangle', 0.11, 1600);
  }

  private sfxRecruit(ctx: AudioContext, out: AudioNode, t: number): void {
    // Steel unsheathe + short warhorn fifth
    this.playNoise(ctx, out, t, 0.18, 'highpass', 1800, 4200, 2.2, 0.14);
    this.playTone(ctx, out, t + 0.05, 220, 220, 0.34, 'sawtooth', 0.1, 780);
    this.playTone(ctx, out, t + 0.15, 329.63, 329.63, 0.42, 'sawtooth', 0.11, 920);
  }

  private sfxSword(ctx: AudioContext, out: AudioNode, t: number): void {
    this.playNoise(ctx, out, t, 0.14, 'bandpass', 2400, 750, 1.8, 0.28);
    this.playTone(ctx, out, t + 0.03, 1850, 620, 0.16, 'sawtooth', 0.11, 2200);
    this.playTone(ctx, out, t + 0.03, 140, 56, 0.12, 'sine', 0.24);
  }

  private sfxArrow(ctx: AudioContext, out: AudioNode, t: number): void {
    // Bowstring twang + whistling shaft + crisp thud
    this.playTone(ctx, out, t, 310, 150, 0.09, 'triangle', 0.16);
    this.playNoise(ctx, out, t + 0.02, 0.2, 'bandpass', 3600, 1400, 3.5, 0.18);
    this.playTone(ctx, out, t + 0.2, 160, 62, 0.09, 'sine', 0.22);
  }

  private sfxFireSpell(ctx: AudioContext, out: AudioNode, t: number): void {
    this.playNoise(ctx, out, t, 0.52, 'bandpass', 1800, 280, 1.1, 0.34);
    this.playTone(ctx, out, t + 0.08, 170, 42, 0.44, 'sawtooth', 0.2, 360);
    this.playNoise(ctx, out, t + 0.16, 0.36, 'lowpass', 1200, 220, 0.8, 0.24);
  }

  private sfxDragonBreath(ctx: AudioContext, out: AudioNode, t: number): void {
    // Massive draconic roar + sweeping furnace flame
    this.playTone(ctx, out, t, 122, 46, 0.92, 'sawtooth', 0.22, 340);
    this.playTone(ctx, out, t, 86, 36, 0.95, 'triangle', 0.26, 240);
    this.playNoise(ctx, out, t + 0.04, 0.9, 'bandpass', 1600, 320, 0.9, 0.4);
    this.playNoise(ctx, out, t + 0.12, 0.78, 'lowpass', 2400, 260, 0.7, 0.26);
  }

  private sfxHeal(ctx: AudioContext, out: AudioNode, t: number): void {
    const notes = [392, 493.88, 587.33, 783.99, 987.77];
    notes.forEach((n, idx) => {
      this.playTone(ctx, out, t + idx * 0.065, n, n, 0.62, 'sine', 0.12);
      this.playTone(ctx, out, t + idx * 0.065, n * 1.5, n * 1.5, 0.35, 'triangle', 0.04);
    });
  }

  private sfxHit(ctx: AudioContext, out: AudioNode, t: number): void {
    this.playTone(ctx, out, t, 170, 48, 0.16, 'sine', 0.35);
    this.playNoise(ctx, out, t, 0.12, 'lowpass', 950, 210, 1.0, 0.24);
  }

  private sfxVictory(ctx: AudioContext, out: AudioNode, t: number): void {
    // Regal heroic fanfare in D major
    const notes = [
      { freq: 293.66, start: 0, dur: 0.24 },
      { freq: 293.66, start: 0.2, dur: 0.22 },
      { freq: 440, start: 0.38, dur: 0.32 },
      { freq: 587.33, start: 0.66, dur: 0.95 },
      { freq: 739.99, start: 0.66, dur: 0.95 },
      { freq: 880, start: 0.74, dur: 0.95 },
    ];
    notes.forEach((n) => {
      this.playTone(ctx, out, t + n.start, n.freq, n.freq, n.dur, 'sawtooth', 0.1, 1450);
      this.playTone(ctx, out, t + n.start, n.freq, n.freq, n.dur, 'triangle', 0.08);
    });
    this.playTone(ctx, out, t + 0.66, 73.42, 65.41, 0.85, 'sine', 0.28);
  }

  private sfxDefeat(ctx: AudioContext, out: AudioNode, t: number): void {
    const notes = [293.66, 261.63, 233.08, 146.83];
    notes.forEach((f, idx) => {
      this.playTone(ctx, out, t + idx * 0.28, f, f * 0.985, 0.68, 'sawtooth', 0.09, 680);
      this.playTone(ctx, out, t + idx * 0.28, f * 0.5, f * 0.49, 0.72, 'triangle', 0.09);
    });
  }

  private sfxLegendaryLoot(ctx: AudioContext, out: AudioNode, t: number): void {
    // Deep mythic boom + shimmering golden chord cascade
    this.playTone(ctx, out, t, 110, 55, 0.9, 'sine', 0.26);
    const sparkle = [587.33, 739.99, 880, 1174.66, 1479.98, 1760];
    sparkle.forEach((f, idx) => {
      this.playTone(ctx, out, t + 0.05 + idx * 0.07, f, f, 0.95, 'sine', 0.11);
      this.playTone(ctx, out, t + 0.05 + idx * 0.07, f * 2, f * 2, 0.55, 'triangle', 0.035);
    });
  }

  private sfxLevelUp(ctx: AudioContext, out: AudioNode, t: number): void {
    const chord = [293.66, 369.99, 440, 587.33, 880];
    chord.forEach((f, idx) => {
      this.playTone(ctx, out, t + idx * 0.08, f, f, 0.75, 'triangle', 0.14, 2400);
      this.playTone(ctx, out, t + idx * 0.08, f * 0.5, f * 0.5, 0.6, 'sawtooth', 0.05, 850);
    });
  }
}

export const soundEngine: SoundEngineApi = new ProceduralSoundEngine();
