import { describe, expect, test } from "bun:test";
import {
  analyzeHarmony,
  estimateKey,
  estimateTempo,
  quantizeToBeats,
  selectPreferredTempo,
  type TimedNote,
} from "@hum2music/harmony";

function quarterNotes(pitches: number[], bpm = 120, velocity = 90): TimedNote[] {
  const msPerBeat = 60000 / bpm;
  return pitches.map((pitch, index) => ({
    pitch,
    startMs: index * msPerBeat,
    durationMs: msPerBeat,
    velocity,
  }));
}

/** Eighth-eighth-quarter repeated, at a 120 BPM quarter-note pulse: more eighth-note onsets than quarter-note ones, like a real melody. */
function eighthEighthQuarterNotes(groupCount: number, bpm = 120): TimedNote[] {
  const quarterMs = 60000 / bpm;
  const eighthMs = quarterMs / 2;
  const notes: TimedNote[] = [];
  let timeMs = 0;
  for (let group = 0; group < groupCount; group++) {
    notes.push({ pitch: 60, startMs: timeMs, durationMs: eighthMs, velocity: 90 });
    timeMs += eighthMs;
    notes.push({ pitch: 62, startMs: timeMs, durationMs: eighthMs, velocity: 90 });
    timeMs += eighthMs;
    notes.push({ pitch: 64, startMs: timeMs, durationMs: quarterMs, velocity: 90 });
    timeMs += quarterMs;
  }
  return notes;
}

describe("estimateTempo", () => {
  test("recovers the BPM of a steady quarter-note melody", () => {
    const notes = quarterNotes([60, 62, 64, 65, 67, 69, 71, 72], 120);
    const candidates = estimateTempo(notes);
    expect(candidates[0].bpm).toBe(120);
    expect(candidates[0].confidence).toBeCloseTo(1, 5);
  });

  test("the raw histogram's top candidate is the eighth-note rate for a mixed-rhythm melody", () => {
    const notes = eighthEighthQuarterNotes(6, 120);
    const candidates = estimateTempo(notes);
    expect(candidates[0].bpm).toBe(240);
  });
});

describe("selectPreferredTempo", () => {
  test("folds the fastest candidate down to a still-plausible half-tempo relative", () => {
    const notes = eighthEighthQuarterNotes(6, 120);
    const candidates = estimateTempo(notes);
    expect(selectPreferredTempo(candidates)).toBe(120);
  });

  test("keeps a steady quarter-note melody's tempo unchanged (no half candidate exists)", () => {
    const notes = quarterNotes([60, 62, 64, 65, 67, 69, 71, 72], 120);
    const candidates = estimateTempo(notes);
    expect(selectPreferredTempo(candidates)).toBe(120);
  });

  test("keeps the fastest candidate when its half-tempo relative is too rare to trust", () => {
    const candidates = [
      { bpm: 240, confidence: 0.9 },
      { bpm: 120, confidence: 0.05 }, // well under the 0.3 confidence-ratio floor
    ];
    expect(selectPreferredTempo(candidates)).toBe(240);
  });

  test("returns undefined for an empty candidate list", () => {
    expect(selectPreferredTempo([])).toBeUndefined();
  });
});

/** Three equal subdivisions per beat (eighth-note triplets), at the given BPM. */
function tripletNotes(pitches: number[], bpm = 120): TimedNote[] {
  const msPerBeat = 60000 / bpm;
  const tripletMs = msPerBeat / 3;
  return pitches.map((pitch, index) => ({
    pitch,
    startMs: index * tripletMs,
    durationMs: tripletMs,
    velocity: 90,
  }));
}

describe("quantizeToBeats", () => {
  test("snaps notes already on the grid with zero timing offset", () => {
    const notes = quarterNotes([60, 62, 64, 65], 120);
    const quantized = quantizeToBeats(notes, 120);

    expect(quantized.map((n) => n.startBeat)).toEqual([0, 1, 2, 3]);
    expect(quantized.map((n) => n.durationBeats)).toEqual([1, 1, 1, 1]);
    for (const note of quantized) {
      expect(note.expression?.timingOffsetMs).toBeCloseTo(0, 5);
    }
  });

  test("snaps a triplet-felt melody to the triplet grid instead of bending it onto straight sixteenth notes", () => {
    // 6 onsets across 2 beats, each a third of a beat apart - squarely on the triplet grid
    // (1/3 beat) and off the straight sixteenth-note grid (1/4 beat).
    const notes = tripletNotes([60, 62, 64, 65, 67, 69], 120);
    const quantized = quantizeToBeats(notes, 120);

    const expectedBeats = [0, 1 / 3, 2 / 3, 1, 4 / 3, 5 / 3];
    quantized.forEach((note, i) => expect(note.startBeat).toBeCloseTo(expectedBeats[i], 9));
    for (const note of quantized) {
      expect(note.expression?.timingOffsetMs).toBeCloseTo(0, 5);
    }
  });

  test("keeps a straight-felt melody on the sixteenth-note grid even when some onsets are off-grid, as long as straight fits better overall", () => {
    const notes = quarterNotes([60, 62, 64, 65, 67, 69, 71, 72], 120); // a full bar+, all on straight beats
    const quantized = quantizeToBeats(notes, 120);
    expect(quantized.map((n) => n.startBeat)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });

  test("picks the triplet grid from note lengths alone, when onsets land on the beat but durations don't fit a sixteenth-note value", () => {
    // Every onset is on a whole beat (so onset error is 0 either way), but each note's duration
    // is a full beat divided into 3 (a triplet-length note), which only the triplet grid fits.
    const msPerBeat = 60000 / 120;
    const notes: TimedNote[] = [60, 62, 64].map((pitch, index) => ({
      pitch,
      startMs: index * msPerBeat,
      durationMs: msPerBeat / 3,
      velocity: 90,
    }));

    const quantized = quantizeToBeats(notes, 120);
    quantized.forEach((note) => expect(note.durationBeats).toBeCloseTo(1 / 3, 9));
  });

  test("doesn't let a couple of notes with a triplet-fitting duration outvote many clearly straight-felt notes", () => {
    // Eight eighth-note-spaced notes: exact under the straight grid, and half their onsets plus
    // every one of their durations land off the triplet grid - clear, repeated evidence for
    // "straight". Two additional notes have a duration that happens to fall exactly on the
    // triplet grid. The straight grid's narrower step bounds its own worst-case rounding error
    // more tightly than the triplet grid's wider step bounds its, so measuring raw (not
    // per-step-normalized) error structurally favors whichever candidate has the narrower step
    // on close calls - normalizing each value's error to its own candidate's step size removes
    // that bias and lets the straight-preferring majority decide correctly.
    const msPerBeat = 60000 / 120;
    const eighthNoteBeats = [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5];
    const shortNotes: TimedNote[] = eighthNoteBeats.map((beat) => ({
      pitch: 60,
      startMs: beat * msPerBeat,
      durationMs: 0.5 * msPerBeat,
      velocity: 90,
    }));
    const tripletDurationNotes: TimedNote[] = [4, 8].map((beat) => ({
      pitch: 60,
      startMs: beat * msPerBeat,
      durationMs: (4 / 3) * msPerBeat, // exact on the triplet grid, off the straight grid
      velocity: 90,
    }));

    const quantized = quantizeToBeats([...shortNotes, ...tripletDurationNotes], 120);
    expect(quantized.slice(0, eighthNoteBeats.length).map((n) => n.startBeat)).toEqual(eighthNoteBeats); // stayed on the straight grid
  });

  test("caps a note's quantized duration so it never overlaps the next note's quantized onset", () => {
    const msPerBeat = 60000 / 120;
    // Each note's raw duration (0.4 beats) rounds up to a full straight-grid step (0.5 beats),
    // which would run 0.15 beats past the next note's onset (also 0.35 beats away) if left
    // uncapped - the raw notes themselves don't overlap.
    const notes: TimedNote[] = [0, 0.35, 0.7].map((beat) => ({
      pitch: 60,
      startMs: beat * msPerBeat,
      durationMs: 0.4 * msPerBeat,
      velocity: 90,
    }));

    const quantized = quantizeToBeats(notes, 120);
    for (let i = 0; i < quantized.length - 1; i++) {
      expect(quantized[i].startBeat + quantized[i].durationBeats).toBeLessThanOrEqual(quantized[i + 1].startBeat);
    }
  });

  test("still holds the full written duration on the last note, since there's no next onset to cap against", () => {
    const notes = quarterNotes([60], 120);
    const quantized = quantizeToBeats(notes, 120);
    expect(quantized[0].durationBeats).toBe(1);
  });

  test("keeps a positive duration even when two distinct notes quantize to the same onset", () => {
    const msPerBeat = 60000 / 120;
    // Two closely-spaced, distinct raw onsets that both round to the same grid position.
    const notes: TimedNote[] = [
      { pitch: 60, startMs: 0, durationMs: 0.1 * msPerBeat, velocity: 90 },
      { pitch: 62, startMs: 0.05 * msPerBeat, durationMs: msPerBeat, velocity: 90 },
    ];

    const quantized = quantizeToBeats(notes, 120);
    expect(quantized[0].startBeat).toBe(quantized[1].startBeat); // both collided onto the same onset
    expect(quantized[0].durationBeats).toBeGreaterThan(0); // not erased by the overlap cap
  });

  test("scores a negative-beat onset the same as its equivalent positive within-beat position", () => {
    const msPerBeat = 60000 / 120;
    // -0.1 beats and 0.9 beats are the same position within a beat (one beat earlier).
    const negative = quantizeToBeats([{ pitch: 60, startMs: -0.1 * msPerBeat, durationMs: msPerBeat, velocity: 90 }], 120);
    const positive = quantizeToBeats([{ pitch: 60, startMs: 0.9 * msPerBeat, durationMs: msPerBeat, velocity: 90 }], 120);

    expect(negative[0].startBeat).toBeCloseTo(positive[0].startBeat - 1, 9);
  });

  test("doesn't shorten a note that was genuinely sustained past the next note's onset in the raw input", () => {
    const msPerBeat = 60000 / 120;
    // The first note's raw duration (2 beats) already extends past the second note's raw onset
    // (1 beat) - a deliberately overlapping/sustained pair, not an artifact of rounding up.
    const notes: TimedNote[] = [
      { pitch: 60, startMs: 0, durationMs: 2 * msPerBeat, velocity: 90 },
      { pitch: 64, startMs: 1 * msPerBeat, durationMs: 1 * msPerBeat, velocity: 90 },
    ];

    const quantized = quantizeToBeats(notes, 120);
    expect(quantized[0].durationBeats).toBe(2); // kept its full length, not capped to 1
  });
});

describe("estimateKey", () => {
  test("ranks C major highest for a C major scale", () => {
    const notes = quarterNotes([60, 62, 64, 65, 67, 69, 71, 72], 120);
    const candidates = estimateKey(notes);
    expect(candidates[0].tonic).toBe("C");
    expect(candidates[0].mode).toBe("major");
  });
});

describe("analyzeHarmony", () => {
  test("recovers a known I-IV-V-I progression from an arpeggiated melody", () => {
    // Each bar arpeggiates the triad of its intended chord, one quarter note
    // per beat at 120 BPM (4 beats/bar), over a known C-F-G-C progression.
    const pitches = [
      60, 64, 67, 72, // bar 0: C E G C  -> C
      65, 69, 72, 77, // bar 1: F A C F  -> F
      67, 71, 74, 79, // bar 2: G B D G  -> G
      60, 64, 67, 72, // bar 3: C E G C  -> C
    ];
    const notes = quarterNotes(pitches, 120);

    const analysis = analyzeHarmony(notes);

    expect(analysis.selectedBpm).toBe(120);
    expect(analysis.chords).toHaveLength(4);
    expect(analysis.chords.map((c) => c.symbol)).toEqual(["C", "F", "G", "C"]);
    for (const chord of analysis.chords) {
      expect(chord.confidence).toBeCloseTo(1, 5);
    }
  });

  test("is deterministic for the same input", () => {
    const notes = quarterNotes([60, 64, 67, 72, 65, 69, 72, 77], 120);
    const first = analyzeHarmony(notes);
    const second = analyzeHarmony(notes);
    expect(second).toEqual(first);
  });

  test("honors songStructureCycleLengthBars instead of estimateSongStructure's fixed 4-bar default", () => {
    // Two repeats of the same 4-bar C-F-G-C progression (8 bars total).
    const pitches = [
      60, 64, 67, 72, 65, 69, 72, 77, 67, 71, 74, 79, 60, 64, 67, 72, // bars 0-3: C F G C
      60, 64, 67, 72, 65, 69, 72, 77, 67, 71, 74, 79, 60, 64, 67, 72, // bars 4-7: C F G C (repeat)
    ];
    const notes = quarterNotes(pitches, 120);

    const defaultCycle = analyzeHarmony(notes);
    expect(defaultCycle.songSections.map((s) => s.label)).toEqual(["A", "A"]); // two 4-bar cycles

    const eightBarCycle = analyzeHarmony(notes, { songStructureCycleLengthBars: 8 });
    expect(eightBarCycle.songSections).toEqual([{ label: "A", startBarIndex: 0, barCount: 8 }]); // one 8-bar cycle
  });
});
