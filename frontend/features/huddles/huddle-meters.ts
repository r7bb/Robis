import { levelOf } from '../voice/voice-note.ts';

/**
 * How loud each voice in a huddle is, from 0 to 1, for the speaking marks:
 * one analyser per voice on a single audio context, read only while you are
 * in the huddle and never kept.
 */
export class LevelMeters {
  private readonly context: AudioContext | null;
  private readonly meters = new Map<
    string,
    { stream: MediaStream; source: MediaStreamAudioSourceNode; analyser: AnalyserNode }
  >();
  private readonly samples = new Uint8Array(256);

  constructor() {
    try {
      this.context = new AudioContext();
    } catch {
      // Without Web Audio there are simply no speaking marks.
      this.context = null;
    }
  }

  /** Meter these voices, by id; any other is let go. */
  watch(streams: ReadonlyMap<string, MediaStream | null>): void {
    for (const [id, meter] of this.meters) {
      if (streams.get(id) === meter.stream) continue;
      meter.source.disconnect();
      this.meters.delete(id);
    }
    if (!this.context) return;
    for (const [id, stream] of streams) {
      if (!stream || this.meters.has(id) || stream.getAudioTracks().length === 0) continue;
      try {
        const source = this.context.createMediaStreamSource(stream);
        const analyser = this.context.createAnalyser();
        analyser.fftSize = this.samples.length;
        source.connect(analyser);
        this.meters.set(id, { stream, source, analyser });
      } catch {
        // A stream that cannot be metered shows no mark; the call goes on.
      }
    }
  }

  /** Each voice's level now, rounded so a steady voice does not redraw the page. */
  read(): Record<string, number> {
    const levels: Record<string, number> = {};
    for (const [id, meter] of this.meters) {
      meter.analyser.getByteTimeDomainData(this.samples);
      levels[id] = Math.round(levelOf(this.samples) * 20) / 20;
    }
    return levels;
  }

  close(): void {
    for (const meter of this.meters.values()) meter.source.disconnect();
    this.meters.clear();
    void this.context?.close().catch(() => undefined);
  }
}
