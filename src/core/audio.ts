import bossThemeUrl from '../assets/audio/boss-infinite-darkness.mp3?url';
import combatThemeUrl from '../assets/audio/combat-rush-point.mp3?url';
import menuThemeUrl from '../assets/audio/menu-truth.mp3?url';

export type SfxName =
  | 'shoot'
  | 'hit'
  | 'explode'
  | 'pickup'
  | 'levelup'
  | 'choose'
  | 'hurt'
  | 'boss'
  | 'emp'
  | 'death';

interface FilterSpec {
  type: BiquadFilterType;
  from: number;
  to?: number;
  q?: number;
}

interface VoiceBase {
  duration: number;
  gain: number;
  delay?: number;
  attack?: number;
  pan?: number;
  send?: number;
  filter?: FilterSpec;
}

type Voice = VoiceBase &
  (
    | { wave: 'noise'; from?: never; to?: never }
    | { wave: OscillatorType; from: number; to: number }
  );

interface SoundSpec {
  voices: Voice[];
  cooldown: number;
  cents: number;
  spread: number;
}

const SOUNDS: Record<SfxName, SoundSpec> = {
  shoot: {
    cooldown: 0.045,
    cents: 40,
    spread: 0.3,
    voices: [
      {
        wave: 'square',
        from: 1240,
        to: 620,
        duration: 0.055,
        gain: 0.03,
        filter: { type: 'lowpass', from: 5200, to: 1600, q: 0.8 },
      },
      {
        wave: 'noise',
        duration: 0.014,
        gain: 0.012,
        filter: { type: 'highpass', from: 3200 },
      },
    ],
  },
  hit: {
    cooldown: 0.03,
    cents: 45,
    spread: 0.35,
    voices: [
      {
        wave: 'triangle',
        from: 340,
        to: 170,
        duration: 0.07,
        gain: 0.032,
        filter: { type: 'lowpass', from: 2600, to: 700 },
      },
      {
        wave: 'noise',
        duration: 0.045,
        gain: 0.02,
        filter: { type: 'bandpass', from: 2200, to: 500, q: 1.4 },
      },
    ],
  },
  explode: {
    cooldown: 0.05,
    cents: 12,
    spread: 0.16,
    voices: [
      {
        wave: 'noise',
        duration: 0.42,
        gain: 0.09,
        filter: { type: 'lowpass', from: 3800, to: 140, q: 1.1 },
        send: 0.5,
      },
      {
        wave: 'sawtooth',
        from: 190,
        to: 42,
        duration: 0.36,
        gain: 0.05,
        filter: { type: 'lowpass', from: 1100, to: 220 },
        send: 0.3,
      },
      {
        wave: 'sine',
        from: 96,
        to: 30,
        duration: 0.48,
        gain: 0.08,
        send: 0.2,
      },
    ],
  },
  pickup: {
    cooldown: 0.04,
    cents: 30,
    spread: 0.35,
    voices: [
      { wave: 'sine', from: 1320, to: 1980, duration: 0.06, gain: 0.024 },
      {
        wave: 'triangle',
        from: 1980,
        to: 2640,
        duration: 0.07,
        gain: 0.014,
        delay: 0.03,
        send: 0.12,
      },
    ],
  },
  levelup: {
    cooldown: 0.12,
    cents: 8,
    spread: 0.18,
    voices: [
      {
        wave: 'square',
        from: 523,
        to: 523,
        duration: 0.1,
        gain: 0.038,
        filter: { type: 'lowpass', from: 3600 },
      },
      {
        wave: 'square',
        from: 659,
        to: 659,
        duration: 0.1,
        gain: 0.038,
        delay: 0.085,
        pan: -0.12,
      },
      {
        wave: 'square',
        from: 784,
        to: 784,
        duration: 0.1,
        gain: 0.038,
        delay: 0.17,
        pan: 0.12,
      },
      {
        wave: 'triangle',
        from: 1046,
        to: 1046,
        duration: 0.24,
        gain: 0.042,
        delay: 0.255,
        send: 0.3,
      },
      {
        wave: 'sine',
        from: 523,
        to: 1046,
        duration: 0.3,
        gain: 0.02,
        delay: 0.255,
        send: 0.35,
      },
    ],
  },
  choose: {
    cooldown: 0.04,
    cents: 15,
    spread: 0.2,
    voices: [
      { wave: 'sine', from: 740, to: 990, duration: 0.09, gain: 0.035 },
      {
        wave: 'triangle',
        from: 1480,
        to: 1980,
        duration: 0.06,
        gain: 0.012,
        delay: 0.03,
        send: 0.15,
      },
    ],
  },
  hurt: {
    cooldown: 0.08,
    cents: 20,
    spread: 0.1,
    voices: [
      {
        wave: 'sawtooth',
        from: 300,
        to: 95,
        duration: 0.16,
        gain: 0.05,
        filter: { type: 'lowpass', from: 1600, to: 240 },
      },
      {
        wave: 'noise',
        duration: 0.12,
        gain: 0.028,
        filter: { type: 'lowpass', from: 1200, to: 180 },
      },
      { wave: 'sine', from: 110, to: 45, duration: 0.2, gain: 0.05 },
    ],
  },
  boss: {
    cooldown: 0.5,
    cents: 6,
    spread: 0.1,
    voices: [
      {
        wave: 'sawtooth',
        from: 160,
        to: 36,
        duration: 1.25,
        gain: 0.085,
        filter: { type: 'lowpass', from: 900, to: 90 },
        send: 0.45,
      },
      {
        wave: 'square',
        from: 320,
        to: 58,
        duration: 0.9,
        gain: 0.045,
        delay: 0.03,
        filter: { type: 'lowpass', from: 2400, to: 400 },
        send: 0.3,
      },
      { wave: 'sine', from: 62, to: 27, duration: 1.6, gain: 0.075, send: 0.25 },
      {
        wave: 'noise',
        duration: 0.9,
        gain: 0.035,
        attack: 0.25,
        filter: { type: 'lowpass', from: 500, to: 90 },
        send: 0.5,
      },
    ],
  },
  emp: {
    cooldown: 0.25,
    cents: 8,
    spread: 0.12,
    voices: [
      {
        wave: 'square',
        from: 1500,
        to: 90,
        duration: 0.42,
        gain: 0.05,
        filter: { type: 'lowpass', from: 7000, to: 700 },
        send: 0.35,
      },
      { wave: 'sine', from: 2600, to: 640, duration: 0.2, gain: 0.028 },
      {
        wave: 'noise',
        duration: 0.32,
        gain: 0.028,
        filter: { type: 'bandpass', from: 3200, to: 260, q: 1.8 },
        send: 0.3,
      },
      { wave: 'sawtooth', from: 80, to: 34, duration: 0.7, gain: 0.05, delay: 0.05, send: 0.3 },
    ],
  },
  death: {
    cooldown: 1,
    cents: 5,
    spread: 0.05,
    voices: [
      {
        wave: 'sawtooth',
        from: 360,
        to: 32,
        duration: 1.35,
        gain: 0.07,
        filter: { type: 'lowpass', from: 1200, to: 120 },
        send: 0.4,
      },
      {
        wave: 'square',
        from: 180,
        to: 24,
        duration: 1.5,
        gain: 0.045,
        delay: 0.04,
        filter: { type: 'lowpass', from: 800, to: 80 },
        send: 0.3,
      },
      {
        wave: 'noise',
        duration: 1,
        gain: 0.035,
        attack: 0.02,
        filter: { type: 'lowpass', from: 1500, to: 90 },
        send: 0.5,
      },
    ],
  },
};

export type MusicName = 'menu' | 'combat' | 'boss';

const MUSIC_TRACKS: Record<MusicName, string> = {
  menu: menuThemeUrl,
  combat: combatThemeUrl,
  boss: bossThemeUrl,
};

const MUSIC_LEVELS: Record<MusicName, number> = {
  menu: 0.22,
  combat: 0.27,
  boss: 0.32,
};

interface MusicSlot {
  el: HTMLAudioElement;
  gain: GainNode;
}

const MAX_ACTIVE = 64;

class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private output: GainNode | null = null;
  private reverb: ConvolverNode | null = null;
  private noise: AudioBuffer | null = null;
  private musicSlots = new Map<MusicName, MusicSlot>();
  private stopTimers = new Map<MusicName, number>();
  private musicWanted: MusicName | null = null;
  private musicPaused = false;
  private unlocked = false;
  private active = 0;
  enabled = true;
  private lastPlay = new Map<SfxName, number>();

  private makeImpulse(ctx: AudioContext): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * 0.55);
    const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let channel = 0; channel < impulse.numberOfChannels; channel += 1) {
      const data = impulse.getChannelData(channel);
      for (let i = 0; i < length; i += 1) {
        const decay = (1 - i / length) ** 2.6;
        data[i] = (Math.random() * 2 - 1) * decay * (channel === 0 ? 0.85 : 1);
      }
    }
    return impulse;
  }

  private ensure(): AudioContext | null {
    if (this.ctx) return this.ctx;
    const Ctor =
      typeof window !== 'undefined'
        ? window.AudioContext ??
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
        : undefined;
    if (!Ctor) return null;
    try {
      const ctx = new Ctor();
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -16;
      compressor.knee.value = 20;
      compressor.ratio.value = 6;
      compressor.attack.value = 0.004;
      compressor.release.value = 0.22;
      const output = ctx.createGain();
      output.gain.value = this.enabled ? 1 : 0.0001;
      const master = ctx.createGain();
      master.gain.value = 0.55;
      master.connect(output);
      output.connect(compressor);
      compressor.connect(ctx.destination);
      const reverb = ctx.createConvolver();
      reverb.buffer = this.makeImpulse(ctx);
      const wet = ctx.createGain();
      wet.gain.value = 0.22;
      reverb.connect(wet);
      wet.connect(compressor);
      this.ctx = ctx;
      this.master = master;
      this.output = output;
      this.reverb = reverb;
    } catch {
      this.ctx = null;
    }
    return this.ctx;
  }

  private noiseSample(ctx: AudioContext): AudioBuffer {
    if (this.noise) return this.noise;
    const length = Math.floor(ctx.sampleRate * 0.5);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
    this.noise = buffer;
    return buffer;
  }

  private prepareMusic(name: MusicName): MusicSlot | null {
    const existing = this.musicSlots.get(name);
    if (existing) return existing;
    const ctx = this.ensure();
    if (!ctx || !this.master) return null;
    const el = new Audio(MUSIC_TRACKS[name]);
    el.loop = true;
    el.preload = 'auto';
    const gain = ctx.createGain();
    gain.gain.value = 0.0001;
    ctx.createMediaElementSource(el).connect(gain);
    gain.connect(this.master);
    const slot = { el, gain };
    this.musicSlots.set(name, slot);
    return slot;
  }

  private clearStopTimer(name: MusicName): void {
    const timer = this.stopTimers.get(name);
    if (timer) {
      window.clearTimeout(timer);
      this.stopTimers.delete(name);
    }
  }

  private rampGain(slot: MusicSlot, level: number, fade: number): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const gain = slot.gain.gain;
    gain.cancelScheduledValues(now);
    gain.setValueAtTime(Math.max(0.0001, gain.value), now);
    gain.linearRampToValueAtTime(level, now + Math.max(0.01, fade));
  }

  private fadeOut(name: MusicName, slot: MusicSlot, fade: number): void {
    if (!this.ctx) return;
    this.clearStopTimer(name);
    if (fade <= 0) {
      slot.gain.gain.cancelScheduledValues(this.ctx.currentTime);
      slot.gain.gain.value = 0.0001;
      slot.el.pause();
      slot.el.currentTime = 0;
      return;
    }
    this.rampGain(slot, 0.0001, fade);
    const timer = window.setTimeout(() => {
      this.stopTimers.delete(name);
      if (this.musicWanted === name) return;
      slot.el.pause();
      slot.el.currentTime = 0;
    }, fade * 1000 + 40);
    this.stopTimers.set(name, timer);
  }

  unlock(): void {
    this.unlocked = true;
    this.musicPaused = false;
    const ctx = this.ensure();
    if (ctx && ctx.state === 'suspended') void ctx.resume();
    if (this.enabled) this.resumeMusic(1.2);
  }

  toggle(): boolean {
    this.enabled = !this.enabled;
    if (this.ctx && this.output) {
      const gain = this.output.gain;
      const now = this.ctx.currentTime;
      gain.cancelScheduledValues(now);
      gain.setValueAtTime(Math.max(0.0001, gain.value), now);
      gain.linearRampToValueAtTime(this.enabled ? 1 : 0.0001, now + 0.08);
    }
    if (this.enabled && this.musicWanted) this.playMusic(this.musicWanted);
    return this.enabled;
  }

  playMusic(name: MusicName, fade = 1.2): void {
    this.musicWanted = name;
    if (!this.enabled) return;
    const ctx = this.ensure();
    const slot = this.prepareMusic(name);
    if (!ctx || !slot) return;
    if (this.musicPaused) {
      slot.gain.gain.value = MUSIC_LEVELS[name];
      return;
    }
    for (const [other, otherSlot] of this.musicSlots) {
      if (other !== name && !otherSlot.el.paused) this.fadeOut(other, otherSlot, fade);
    }
    this.clearStopTimer(name);
    const alreadyPlaying = !slot.el.paused;
    if (alreadyPlaying) {
      if (this.unlocked) this.rampGain(slot, MUSIC_LEVELS[name], fade);
      return;
    }
    if (!this.unlocked) {
      slot.gain.gain.value = 0.0001;
      return;
    }
    this.rampGain(slot, MUSIC_LEVELS[name], fade);
    slot.el.currentTime = 0;
    void slot.el.play().catch(() => {});
  }

  stopMusic(fade = 1): void {
    this.musicWanted = null;
    this.musicPaused = false;
    for (const [name, slot] of this.musicSlots) this.fadeOut(name, slot, fade);
  }

  pauseMusic(): void {
    this.musicPaused = true;
    for (const slot of this.musicSlots.values()) {
      if (!slot.el.paused) slot.el.pause();
    }
  }

  resumeMusic(fade = 0): void {
    this.musicPaused = false;
    if (!this.musicWanted) return;
    const slot = this.prepareMusic(this.musicWanted);
    if (!slot) return;
    if (this.ctx && this.ctx.state === 'suspended') void this.ctx.resume();
    if (!this.unlocked) return;
    const level = MUSIC_LEVELS[this.musicWanted];
    if (slot.el.paused) this.rampGain(slot, level, Math.max(0.3, fade));
    else if (fade > 0) this.rampGain(slot, level, fade);
    void slot.el.play().catch(() => {});
  }

  play(name: SfxName): void {
    if (!this.enabled) return;
    const ctx = this.ensure();
    if (!ctx || !this.master) return;
    if (ctx.state === 'suspended') return;
    if (this.active >= MAX_ACTIVE) return;
    const spec = SOUNDS[name];
    const now = ctx.currentTime;
    const last = this.lastPlay.get(name) ?? -1;
    if (now - last < spec.cooldown) return;
    this.lastPlay.set(name, now);

    const pitch = 2 ** (((Math.random() * 2 - 1) * spec.cents) / 1200);
    for (const voice of spec.voices) {
      this.playVoice(ctx, voice, now, pitch, spec.spread);
    }
  }

  private playVoice(
    ctx: AudioContext,
    voice: Voice,
    now: number,
    pitch: number,
    spread: number,
  ): void {
    const start = now + (voice.delay ?? 0);
    const duration = Math.max(0.01, voice.duration);
    const source: AudioScheduledSourceNode =
      voice.wave === 'noise' ? ctx.createBufferSource() : ctx.createOscillator();
    if (voice.wave === 'noise') {
      (source as AudioBufferSourceNode).buffer = this.noiseSample(ctx);
    } else {
      const osc = source as OscillatorNode;
      osc.type = voice.wave;
      osc.frequency.setValueAtTime(voice.from * pitch, start);
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(18, voice.to * pitch),
        start + duration,
      );
    }

    const nodes: AudioNode[] = [source];
    let head: AudioNode = source;
    if (voice.filter) {
      const filter = ctx.createBiquadFilter();
      filter.type = voice.filter.type;
      filter.Q.value = voice.filter.q ?? 0.7;
      filter.frequency.setValueAtTime(voice.filter.from, start);
      if (voice.filter.to !== undefined) {
        filter.frequency.exponentialRampToValueAtTime(
          Math.max(30, voice.filter.to),
          start + duration,
        );
      }
      head.connect(filter);
      head = filter;
      nodes.push(filter);
    }

    const gain = ctx.createGain();
    const pan = ctx.createStereoPanner();
    pan.pan.value = Math.max(
      -1,
      Math.min(1, (voice.pan ?? 0) + (Math.random() * 2 - 1) * spread),
    );
    const attack = Math.min(voice.attack ?? 0.005, duration * 0.5);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(voice.gain, start + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    head.connect(gain);
    gain.connect(pan);
    pan.connect(this.master as GainNode);
    nodes.push(gain, pan);

    if (voice.send && this.reverb) {
      const send = ctx.createGain();
      send.gain.value = voice.send;
      pan.connect(send);
      send.connect(this.reverb);
      nodes.push(send);
    }

    source.start(start);
    source.stop(start + duration + 0.03);
    this.active += 1;
    source.onended = () => {
      this.active -= 1;
      for (const node of nodes) node.disconnect();
    };
  }
}

export const sfx = new Sfx();
