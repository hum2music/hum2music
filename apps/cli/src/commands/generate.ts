import { parseArgs } from "node:util";
import {
  ARRANGEABLE_INSTRUMENTS,
  composeTracks,
  type ArrangeableInstrument,
  type ComposedTrack,
} from "@hum2music/arrangement";
import {
  decodeWav,
  encodeWavPcm16,
  midiNoteToFrequency,
  reduceNoise,
  transcribeMelody,
} from "@hum2music/audio-analysis";
import { analyzeHarmony, type TimedNote } from "@hum2music/harmony";
import { noteEventsToMidiNotes, writeMultiTrackMidiFile, type MidiNoteEvent, type MidiTrack } from "@hum2music/midi";
import {
  classifyDrumNote,
  renderToSamples,
  type DrumRenderNote,
  type PitchedRenderNote,
  type Timbre,
} from "@hum2music/rendering";
import { readFileAsArrayBuffer, writeFileData } from "../fs-compat.ts";

const DEFAULT_SEED = 42;

const HELP = `Usage: hum2music generate <input.wav> -o <song.mid> [options]

Transcribe and arrange a hummed WAV into a multi-track MIDI/WAV song, using the
fixed built-in instrument set (piano/bass/drums/guitar). For a pluggable
instrument/style/composer/renderer pipeline, see \`hum2music compose --help\`.

Options:
  -o, --output <file>         Output .mid file path (required)
      --wav <file>            Also render and write a WAV preview
      --instruments <list>    Comma-separated subset of piano,bass,drums,guitar (default: all)
      --style <id>            pop|ballad (default: pop)
      --song-structure        Vary humanize intensity by detected song section
      --song-structure-cycle-bars <number>
                              Override song-structure detection's 4-bar cycle-length assumption
      --humanize <0-1>        Apply rule-based timing/velocity humanization (default: none)
      --seed <number>         Seed for deterministic humanization (default: ${DEFAULT_SEED})
      --bpm <number>          Override tempo detection with a fixed BPM
  -h, --help                  Show this help message

Example:
  hum2music generate input.wav -o song.mid --wav song.wav --style ballad --humanize 0.5`;

export async function runGenerate(args: string[]): Promise<void> {
  const { values, positionals } = parseArgs({
    args,
    options: {
      output: { type: "string", short: "o" },
      wav: { type: "string" },
      instruments: { type: "string" },
      humanize: { type: "string" },
      seed: { type: "string" },
      bpm: { type: "string" },
      style: { type: "string" },
      "song-structure": { type: "boolean", default: false },
      "song-structure-cycle-bars": { type: "string" },
      help: { type: "boolean", short: "h", default: false },
    },
    allowPositionals: true,
  });

  if (values.help) {
    console.log(HELP);
    return;
  }

  const inputPath = positionals[0];
  const outputPath = values.output;
  if (!inputPath || !outputPath) {
    console.error(HELP);
    process.exit(1);
  }

  const buffer = await readFileAsArrayBuffer(inputPath);
  const { sampleRate, samples } = decodeWav(buffer);
  const denoisedSamples = reduceNoise(samples, sampleRate);
  const transcribedNotes = transcribeMelody(denoisedSamples, sampleRate);

  if (transcribedNotes.length === 0) {
    console.error("No valid pitch could be detected in the input audio.");
    process.exit(1);
  }

  const timedNotes: TimedNote[] = transcribedNotes.map((note) => ({
    pitch: note.midiPitch,
    startMs: note.startMs,
    durationMs: note.durationMs,
    velocity: note.velocity,
  }));

  const overrideBpm = values.bpm !== undefined ? Number(values.bpm) : undefined;
  const songStructureCycleLengthBars =
    values["song-structure-cycle-bars"] !== undefined ? Number(values["song-structure-cycle-bars"]) : undefined;
  const { melody, chords, songSections, selectedBpm } = analyzeHarmony(timedNotes, { overrideBpm, songStructureCycleLengthBars });

  const seed = values.seed !== undefined ? Number(values.seed) : DEFAULT_SEED;
  const tracks = composeTracks({
    melody,
    chords,
    instruments: parseInstruments(values.instruments),
    humanizeAmount: values.humanize !== undefined ? Number(values.humanize) : 0,
    seed,
    bpm: selectedBpm,
    style: values.style,
    songSections: values["song-structure"] ? songSections : undefined,
  });

  const midiTracks: MidiTrack[] = tracks.map((track) => ({
    notes: noteEventsToMidiNotes(track.notes, selectedBpm),
    channel: track.channel,
    programNumber: track.programNumber,
  }));
  const midiBytes = writeMultiTrackMidiFile(midiTracks, { bpm: selectedBpm });
  await writeFileData(outputPath, midiBytes);
  console.log(`Wrote ${midiTracks.length} track(s) to ${outputPath}`);

  if (values.wav) {
    const wavBytes = renderTracksToWav(tracks, selectedBpm, seed);
    await writeFileData(values.wav, wavBytes);
    console.log(`Wrote WAV preview to ${values.wav}`);
  }
}

function parseInstruments(raw: string | undefined): ArrangeableInstrument[] {
  if (raw === undefined) return [...ARRANGEABLE_INSTRUMENTS];
  return raw
    .split(",")
    .map((value) => value.trim())
    .filter((value): value is ArrangeableInstrument => (ARRANGEABLE_INSTRUMENTS as readonly string[]).includes(value));
}

function renderTracksToWav(tracks: ComposedTrack[], bpm: number, seed: number): ArrayBuffer {
  const pitchedNotes: PitchedRenderNote[] = [];
  const drumNotes: DrumRenderNote[] = [];

  for (const track of tracks) {
    const midiNotes: MidiNoteEvent[] = noteEventsToMidiNotes(track.notes, bpm);
    if (track.instrument === "drums") {
      for (const note of midiNotes) {
        drumNotes.push({
          startMs: note.startMs,
          durationMs: note.durationMs,
          velocity: note.velocity,
          drumType: classifyDrumNote(note.pitch),
        });
      }
    } else {
      const timbre = track.instrument as Timbre;
      for (const note of midiNotes) {
        pitchedNotes.push({
          startMs: note.startMs,
          durationMs: note.durationMs,
          velocity: note.velocity,
          frequencyHz: midiNoteToFrequency(note.pitch),
          timbre,
        });
      }
    }
  }

  return encodeWavPcm16(renderToSamples(pitchedNotes, drumNotes, { seed }), 44100);
}
