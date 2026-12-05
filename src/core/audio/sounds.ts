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

export type Voice = VoiceBase &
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

export const SOUNDS: Record<SfxName, SoundSpec> = {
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
