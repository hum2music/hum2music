import type { ChordEvent, NoteEvent } from "@hum2music/core";
import { describe, expect, test } from "bun:test";
import { generateBassArrangement, KICK_PITCH } from "@hum2music/arrangement";

function chord(symbol: string, startBeat: number): ChordEvent {
  return { symbol, startBeat, durationBeats: 4, confidence: 1 };
}

function kick(startBeat: number): NoteEvent {
  return { pitch: KICK_PITCH, startBeat, durationBeats: 0.1, velocity: 85 };
}

describe("generateBassArrangement", () => {
  test("plays the root on beats 1 and 3, and an approach note into the next chord's root on beat 4", () => {
    const notes = generateBassArrangement([chord("C", 0), chord("F", 4)]);
    const bar0 = notes.filter((n) => n.startBeat >= 0 && n.startBeat < 4).sort((a, b) => a.startBeat - b.startBeat);

    expect(bar0).toHaveLength(3);
    expect(bar0[0]).toMatchObject({ pitch: 36, startBeat: 0, durationBeats: 2 }); // C2, beats 1-2
    expect(bar0[1]).toMatchObject({ pitch: 36, startBeat: 2, durationBeats: 1 }); // C2, beat 3
    expect(bar0[2]).toMatchObject({ pitch: 40, startBeat: 3, durationBeats: 1 }); // F2 (41) - 1 semitone, beat 4
  });

  test("holds the root through beat 4 on the final bar (no next chord to approach)", () => {
    const notes = generateBassArrangement([chord("C", 0)]);
    const lastNote = notes.sort((a, b) => a.startBeat - b.startBeat).at(-1)!;
    expect(lastNote).toMatchObject({ pitch: 36, startBeat: 3, durationBeats: 1 });
  });

  test("skips a bar whose chord symbol can't be parsed", () => {
    const notes = generateBassArrangement([chord("Cadd9", 0), chord("C", 4)]);
    expect(notes.every((note) => note.startBeat >= 4)).toBe(true);
  });

  test("with a drum track whose kicks match the default beats 1 and 3, behaves exactly as without one", () => {
    const chords = [chord("C", 0), chord("F", 4)];
    const drumNotes = [kick(0), kick(2)];

    const withDrums = generateBassArrangement(chords, { drumNotes });
    const withoutDrums = generateBassArrangement(chords);
    expect(withDrums).toEqual(withoutDrums);
  });

  test("with a drum track that only kicks once per bar (e.g. sparse density or an intro bar), holds the root through beat 3 instead of re-striking it", () => {
    const chords = [chord("C", 0), chord("F", 4)];
    const drumNotes = [kick(0), kick(4)]; // one kick per bar, both on beat 1

    const notes = generateBassArrangement(chords, { drumNotes });
    const bar0 = notes.filter((n) => n.startBeat >= 0 && n.startBeat < 4).sort((a, b) => a.startBeat - b.startBeat);

    expect(bar0).toHaveLength(2); // one held root note, then the beat-4 approach note
    expect(bar0[0]).toMatchObject({ pitch: 36, startBeat: 0, durationBeats: 3 });
  });

  test("with a drum track that has no kicks at all in a bar, falls back to the default beats 1 and 3", () => {
    const chords = [chord("C", 0)];
    const notes = generateBassArrangement(chords, { drumNotes: [] });
    const withoutDrums = generateBassArrangement(chords);
    expect(notes).toEqual(withoutDrums);
  });

  test("syncs to kicks that fall off the usual beats 1/3 grid", () => {
    const chords = [chord("C", 0)];
    const drumNotes = [kick(0), kick(1.5)];

    const notes = generateBassArrangement(chords, { drumNotes });
    const sorted = notes.sort((a, b) => a.startBeat - b.startBeat);

    expect(sorted[0]).toMatchObject({ pitch: 36, startBeat: 0, durationBeats: 1.5 });
    expect(sorted[1]).toMatchObject({ pitch: 36, startBeat: 1.5, durationBeats: 1.5 });
  });

  test("ignores a kick that lands in the beat-4 approach slot, instead of emitting an overlapping note there", () => {
    const chords = [chord("C", 0), chord("F", 4)];
    const drumNotes = [kick(0), kick(3)]; // a kick at beat 4, same slot as the chromatic approach note

    const notes = generateBassArrangement(chords, { drumNotes });
    const bar0 = notes.filter((n) => n.startBeat >= 0 && n.startBeat < 4).sort((a, b) => a.startBeat - b.startBeat);

    expect(bar0).toHaveLength(2); // one held root note through beat 3, then the approach note - no overlap
    expect(bar0[0]).toMatchObject({ pitch: 36, startBeat: 0, durationBeats: 3 });
    expect(bar0[1].startBeat).toBe(3);
  });

  test("deduplicates a repeated kick onset instead of emitting a zero-duration note", () => {
    const chords = [chord("C", 0)];
    const drumNotes = [kick(0), kick(0), kick(2)];

    const notes = generateBassArrangement(chords, { drumNotes });
    const sorted = notes.sort((a, b) => a.startBeat - b.startBeat);

    expect(sorted).toHaveLength(3);
    expect(sorted.every((n) => n.durationBeats > 0)).toBe(true);
  });
});
