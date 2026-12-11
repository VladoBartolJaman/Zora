// Real-time PCM 16kHz/24kHz audio utilities, VAD helper, and Web Audio call/alarm synthesizer

export function downsampleTo16kHz(
  samples: Float32Array,
  sourceSampleRate: number
): Float32Array {
  if (sourceSampleRate === 16000) return samples;
  const ratio = sourceSampleRate / 16000;
  const newLength = Math.floor(samples.length / ratio);
  const result = new Float32Array(newLength);
  let offsetResult = 0;
  let offsetBuffer = 0;

  while (offsetResult < result.length) {
    const nextOffsetBuffer = Math.round((offsetResult + 1) * ratio);
    let accum = 0;
    let count = 0;
    for (
      let i = offsetBuffer;
      i < nextOffsetBuffer && i < samples.length;
      i++
    ) {
      accum += samples[i];
      count++;
    }
    result[offsetResult] = count > 0 ? accum / count : 0;
    offsetResult++;
    offsetBuffer = nextOffsetBuffer;
  }
  return result;
}

export function float32ToBase64Pcm16(samples: Float32Array): string {
  const buffer = new ArrayBuffer(samples.length * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function computeRms(samples: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < samples.length; i++) {
    sum += samples[i] * samples[i];
  }
  return Math.sqrt(sum / Math.max(1, samples.length));
}

const MUMBLE_FILLERS = new Set([
  "da",
  "ne",
  "aha",
  "mh",
  "mhm",
  "hmm",
  "hm",
  "mmm",
  "uh",
  "ah",
  "eh",
  "ovaj",
  "ok",
  "dobro",
  "jesam",
  "halo",
  "ej",
]);

/**
 * Protects against sleep-mumbling: returns true only when STT transcription
 * confirms meaningful speech (at least 2 real words or a clear substantive phrase).
 */
export function isMeaningfulTranscript(text: string): boolean {
  const cleaned = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .trim();
  if (!cleaned) return false;

  const words = cleaned.split(/\s+/).filter(Boolean);
  const meaningfulWords = words.filter(
    (w) => !MUMBLE_FILLERS.has(w) && w.length >= 2
  );

  if (meaningfulWords.length >= 2) return true;
  if (words.length >= 3 && cleaned.length >= 10) return true;
  if (meaningfulWords.length === 1 && meaningfulWords[0].length >= 6) return true;
  return false;
}

/**
 * Gapless 24kHz PCM playback queue for Gemini Live API audio output.
 */
export class GaplessPcmPlayer {
  private ctx: AudioContext | null = null;
  private gainNode: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private nextStartTime = 0;
  private activeSources = new Set<AudioBufferSourceNode>();
  private speakerBoost = true;

  public init() {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      this.ctx = new AudioCtx({ sampleRate: 24000 });
      this.gainNode = this.ctx.createGain();
      this.gainNode.gain.value = this.speakerBoost ? 1.15 : 0.72;
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 256;
      this.gainNode.connect(this.analyser);
      this.analyser.connect(this.ctx.destination);
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume();
    }
  }

  public setSpeakerMode(speakerOn: boolean) {
    this.speakerBoost = speakerOn;
    if (this.gainNode && this.ctx) {
      this.gainNode.gain.setTargetAtTime(
        speakerOn ? 1.15 : 0.72,
        this.ctx.currentTime,
        0.04
      );
    }
  }

  public enqueueBase64Pcm24k(base64: string) {
    this.init();
    if (!this.ctx || !this.gainNode) return;

    const binary = atob(base64);
    const len = binary.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binary.charCodeAt(i);
    }

    const int16 = new Int16Array(bytes.buffer);
    const float32 = new Float32Array(int16.length);
    for (let i = 0; i < int16.length; i++) {
      float32[i] = int16[i] / 32768;
    }

    const audioBuffer = this.ctx.createBuffer(1, float32.length, 24000);
    audioBuffer.copyToChannel(float32, 0);

    const source = this.ctx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(this.gainNode);

    const now = this.ctx.currentTime;
    if (this.nextStartTime < now + 0.015) {
      this.nextStartTime = now + 0.02;
    }

    source.start(this.nextStartTime);
    this.nextStartTime += audioBuffer.duration;
    this.activeSources.add(source);

    source.onended = () => {
      this.activeSources.delete(source);
    };
  }

  public isPlaying(): boolean {
    if (!this.ctx) return false;
    return this.activeSources.size > 0 || this.nextStartTime > this.ctx.currentTime + 0.05;
  }

  public getOutputLevel(): number {
    if (!this.analyser) return 0;
    const data = new Uint8Array(this.analyser.frequencyBinCount);
    this.analyser.getByteTimeDomainData(data);
    let sum = 0;
    for (let i = 0; i < data.length; i++) {
      const v = (data[i] - 128) / 128;
      sum += v * v;
    }
    return Math.min(1, Math.sqrt(sum / data.length) * 3.2);
  }

  public interrupt() {
    for (const src of this.activeSources) {
      try {
        src.stop();
      } catch {
        // already stopped
      }
    }
    this.activeSources.clear();
    if (this.ctx) {
      this.nextStartTime = this.ctx.currentTime;
    }
  }

  public close() {
    this.interrupt();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
      this.gainNode = null;
      this.analyser = null;
    }
  }
}

/**
 * Synthesizes realistic VoIP ringtones, Level 1 In-Call alarm pulses,
 * Offline Fail-Safe alarm, and CallKit chimes via Web Audio API.
 */
export class CallToneSynthesizer {
  private ctx: AudioContext | null = null;
  private ringInterval: number | null = null;
  private alarmInterval: number | null = null;
  private alarmMuted = false;

  private ensureContext(): AudioContext | null {
    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext })
            .webkitAudioContext;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === "suspended") {
        void this.ctx.resume();
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  private playTone(
    freq: number,
    startOffset: number,
    duration: number,
    volume: number,
    type: OscillatorType = "sine"
  ) {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime + startOffset);

    const start = ctx.currentTime + startOffset;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(start);
    osc.stop(start + duration + 0.02);
  }

  public startRingtone() {
    this.stopRingtone();
    const playPhrase = () => {
      // Crisp iOS-inspired harmonic dawn ringtone motif
      const notes = [
        { f: 659.25, t: 0.0, d: 0.18 },
        { f: 783.99, t: 0.16, d: 0.18 },
        { f: 987.77, t: 0.32, d: 0.24 },
        { f: 1318.51, t: 0.54, d: 0.36 },
        { f: 987.77, t: 0.94, d: 0.22 },
        { f: 1174.66, t: 1.14, d: 0.42 },
      ];
      for (const n of notes) {
        this.playTone(n.f, n.t, n.d, 0.18, "triangle");
        this.playTone(n.f * 2, n.t, n.d * 0.6, 0.04, "sine");
      }
    };
    playPhrase();
    this.ringInterval = window.setInterval(playPhrase, 2600);
  }

  public stopRingtone() {
    if (this.ringInterval !== null) {
      window.clearInterval(this.ringInterval);
      this.ringInterval = null;
    }
  }

  public startInCallAlarm() {
    this.stopInCallAlarm();
    this.alarmMuted = false;
    const playPulse = () => {
      if (this.alarmMuted) return;
      // Distinct, piercing yet clean dual-tone wake-up pulse
      this.playTone(932.33, 0.0, 0.14, 0.22, "square");
      this.playTone(1244.51, 0.17, 0.14, 0.22, "square");
      this.playTone(932.33, 0.34, 0.14, 0.22, "square");
    };
    playPulse();
    this.alarmInterval = window.setInterval(playPulse, 950);
  }

  public setAlarmPaused(paused: boolean) {
    this.alarmMuted = paused;
  }

  public stopInCallAlarm() {
    if (this.alarmInterval !== null) {
      window.clearInterval(this.alarmInterval);
      this.alarmInterval = null;
    }
    this.alarmMuted = false;
  }

  public playAnswerChime() {
    this.playTone(523.25, 0, 0.11, 0.14, "sine");
    this.playTone(659.25, 0.09, 0.16, 0.14, "sine");
  }

  public playHangupChime() {
    this.playTone(587.33, 0, 0.12, 0.14, "sine");
    this.playTone(440.0, 0.1, 0.18, 0.12, "sine");
  }

  public dispose() {
    this.stopRingtone();
    this.stopInCallAlarm();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
