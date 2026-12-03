// Short, offline cues for the two mini-games. Filtered noise supplies the
// mechanical texture while a quiet pitched layer gives each action a shape.
type LayerOptions = { delay?: number; attack?: number; endFrequency?: number };

type NoiseFilter = 'bandpass' | 'lowpass';

type Layer = LayerOptions & {
  frequency: number;
  seconds: number;
  level: number;
} & ({ voice: 'sine'; noise?: false } | { voice: NoiseFilter; noise: true });

function tone(frequency: number, seconds: number, level: number, options?: LayerOptions): Layer {
  return { voice: 'sine', frequency, seconds, level, ...options };
}

function texture(
  voice: NoiseFilter,
  frequency: number,
  seconds: number,
  level: number,
  options?: LayerOptions
): Layer {
  return { voice, frequency, seconds, level, noise: true, ...options };
}

const cues = {
  control: [
    texture('bandpass', 1900, .027, .11),
    tone(430, .034, .029),
  ],
  reject: [
    texture('bandpass', 820, .044, .14),
    tone(230, .092, .060, { endFrequency: 150 }),
  ],
  'robot-fit': [
    texture('bandpass', 1180, .046, .23),
    tone(176, .094, .095, { endFrequency: 124 }),
    texture('bandpass', 2600, .045, .13, { delay: .037 }),
  ],
  'robot-power': [
    texture('bandpass', 1400, .043, .15),
    texture('lowpass', 190, .3, .23, { attack: .09, endFrequency: 1200 }),
    tone(126, .28, .082, { attack: .055, endFrequency: 280 }),
    tone(440, .16, .045, { delay: .18, attack: .028 }),
  ],
  'robot-deploy': [
    texture('bandpass', 430, .19, .18, { attack: .048, endFrequency: 980 }),
    tone(146, .17, .069, { attack: .02, endFrequency: 206 }),
    texture('bandpass', 1750, .04, .12, { delay: .14 }),
  ],
  'robot-start': [
    texture('bandpass', 620, .062, .17),
    tone(185, .082, .054, { endFrequency: 235 }),
  ],
  'robot-drive': [
    texture('lowpass', 480, .12, .16, { attack: .016, endFrequency: 860 }),
    tone(95, .113, .054, { attack: .012, endFrequency: 151 }),
  ],
  'robot-turn': [
    texture('bandpass', 1050, .09, .14, { attack: .009, endFrequency: 650 }),
    tone(212, .073, .043, { attack: .008, endFrequency: 158 }),
  ],
  'robot-jump': [
    texture('bandpass', 280, .186, .22, { attack: .02, endFrequency: 1430 }),
    tone(122, .16, .065, { attack: .016, endFrequency: 281 }),
  ],
  'robot-impact': [
    texture('lowpass', 1180, .14, .28, { endFrequency: 300 }),
    tone(117, .135, .12, { endFrequency: 63 }),
    texture('bandpass', 1100, .068, .14, { delay: .084 }),
  ],
  'robot-star': [
    tone(660, .148, .068),
    tone(990, .23, .063, { delay: .058 }),
    tone(1980, .12, .021, { delay: .058 }),
  ],
  'robot-finish': [
    texture('bandpass', 940, .08, .17),
    tone(294, .26, .087, { attack: .012 }),
    tone(440, .31, .079, { delay: .082, attack: .014 }),
    tone(587, .34, .085, { delay: .155, attack: .018 }),
  ],
  'lander-launch': [
    texture('lowpass', 165, .485, .34, { attack: .11, endFrequency: 780 }),
    tone(73, .39, .11, { attack: .088, endFrequency: 129 }),
    texture('bandpass', 530, .31, .15, { delay: .077, attack: .09, endFrequency: 1900 }),
  ],
  'lander-miss': [
    texture('lowpass', 670, .24, .3, { endFrequency: 170 }),
    tone(110, .18, .099, { endFrequency: 54 }),
    texture('bandpass', 480, .10, .13, { delay: .085 }),
  ],
  'lander-touchdown': [
    texture('bandpass', 520, .092, .18),
    tone(123, .1, .077, { endFrequency: 79 }),
    tone(440, .16, .053, { delay: .068, attack: .014 }),
    tone(659, .27, .07, { delay: .138, attack: .024 }),
  ],
  'lander-diagnostic': [
    tone(510, .12, .054, { attack: .01 }),
    tone(765, .17, .05, { delay: .062, attack: .012 }),
  ],
  'lander-finish': [
    tone(220, .42, .071, { attack: .09 }),
    tone(330, .4, .062, { delay: .046, attack: .077 }),
    tone(440, .44, .072, { delay: .14, attack: .062 }),
    tone(660, .32, .052, { delay: .23, attack: .064 }),
  ],
} satisfies Record<string, Layer[]>;

export type GameCue = keyof typeof cues;

const noiseBuffers = new WeakMap<BaseAudioContext, AudioBuffer>();

function noiseBuffer(context: BaseAudioContext) {
  const existing = noiseBuffers.get(context);
  if (existing) return existing;

  const buffer = context.createBuffer(1, Math.ceil(context.sampleRate * .6), context.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  noiseBuffers.set(context, buffer);
  return buffer;
}

export function scheduleGameCue(context: BaseAudioContext, output: AudioNode, cue: GameCue) {
  for (const layer of cues[cue]) {
    const start = context.currentTime + (layer.delay ?? 0);
    const end = start + layer.seconds;
    const envelope = context.createGain();
    envelope.gain.setValueAtTime(.0001, start);
    envelope.gain.linearRampToValueAtTime(layer.level, start + (layer.attack ?? .004));
    envelope.gain.exponentialRampToValueAtTime(.0001, end);
    envelope.connect(output);

    let source: AudioScheduledSourceNode;
    let filter: BiquadFilterNode | undefined;
    if (layer.noise) {
      const noise = context.createBufferSource();
      noise.buffer = noiseBuffer(context);
      filter = context.createBiquadFilter();
      filter.type = layer.voice;
      filter.Q.value = .7;
      filter.frequency.setValueAtTime(layer.frequency, start);
      if (layer.endFrequency) filter.frequency.exponentialRampToValueAtTime(layer.endFrequency, end);
      noise.connect(filter);
      filter.connect(envelope);
      source = noise;
    } else {
      const oscillator = context.createOscillator();
      oscillator.type = layer.voice;
      oscillator.frequency.setValueAtTime(layer.frequency, start);
      if (layer.endFrequency) oscillator.frequency.exponentialRampToValueAtTime(layer.endFrequency, end);
      oscillator.connect(envelope);
      source = oscillator;
    }

    source.onended = () => {
      source.disconnect();
      filter?.disconnect();
      envelope.disconnect();
    };
    source.start(start);
    source.stop(end);
  }
}
