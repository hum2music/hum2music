import type { NoteEvent } from "@hum2music/core";
import { describe, expect, test } from "bun:test";
import { humanizeDrumTrack } from "@hum2music/expression";

function drumHits(): NoteEvent[] {
  return Array.from({ length: 8 }, (_, i) => ({ pitch: 36, startBeat: i * 0.5, durationBeats: 0.1, velocity: 80 }));
}

describe("humanizeDrumTrack", () => {
  test("is a no-op at humanizeAmount 0", () => {
    const notes = drumHits();
    expect(humanizeDrumTrack(notes, { humanizeAmount: 0, seed: 1 })).toEqual(notes);
  });

  test("is deterministic for the same seed", () => {
    const notes = drumHits();
    const a = humanizeDrumTrack(notes, { humanizeAmount: 1, seed: 7 });
    const b = humanizeDrumTrack(notes, { humanizeAmount: 1, seed: 7 });
    expect(b).toEqual(a);
  });

  test("preserves note count and adds timing/velocity variation without changing pitch", () => {
    const notes = drumHits();
    const result = humanizeDrumTrack(notes, { humanizeAmount: 1, seed: 3 });

    expect(result).toHaveLength(notes.length);
    expect(result.map((n) => n.pitch)).toEqual(notes.map((n) => n.pitch));
    expect(result.some((n, i) => n.velocity !== notes[i].velocity)).toBe(true);
    expect(result.some((n) => (n.expression?.timingOffsetMs ?? 0) !== 0)).toBe(true);
  });

  test("keeps velocity within the valid MIDI range", () => {
    const notes = drumHits();
    const result = humanizeDrumTrack(notes, { humanizeAmount: 1, seed: 42 });
    for (const note of result) {
      expect(note.velocity).toBeGreaterThanOrEqual(1);
      expect(note.velocity).toBeLessThanOrEqual(127);
    }
  });

  test("gives an identically-repeating pattern different jitter per barIndex", () => {
    const notes = drumHits();
    const bar0 = humanizeDrumTrack(notes, { humanizeAmount: 1, seed: 42, barIndex: 0 });
    const bar1 = humanizeDrumTrack(notes, { humanizeAmount: 1, seed: 42, barIndex: 1 });
    expect(bar1).not.toEqual(bar0);
  });

  test("can add ghost notes around a snare hit at full humanize amount", () => {
    const notes = [...drumHits(), { pitch: 38, startBeat: 1, durationBeats: 0.1, velocity: 80 }];

    // The drums baseline's ghostNoteProbability is low (0.15 at humanizeAmount 1), so sweep a
    // few seeds and confirm at least one produces an extra note - a flaky-looking but
    // deterministic check, same approach as this suite's other seed-dependent assertions.
    const gotGhostForSomeSeed = Array.from({ length: 20 }, (_, seed) => humanizeDrumTrack(notes, { humanizeAmount: 1, seed })).some(
      (result) => result.length > notes.length,
    );
    expect(gotGhostForSomeSeed).toBe(true);
  });
});
