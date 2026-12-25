import type { NoteEvent } from "@hum2music/core";
import { describe, expect, test } from "bun:test";
import { insertGhostNotes } from "@hum2music/expression";

const SNARE_PITCH = 38;
const KICK_PITCH = 36;

function snareHit(startBeat: number): NoteEvent {
  return { pitch: SNARE_PITCH, startBeat, durationBeats: 0.1, velocity: 80 };
}

describe("insertGhostNotes", () => {
  test("is a no-op at probability 0", () => {
    const notes = [snareHit(1)];
    expect(insertGhostNotes(notes, 0, () => 0)).toEqual(notes);
  });

  test("inserts a quiet ghost hit a sixteenth note before a snare hit when the draw beats the probability", () => {
    const notes = [snareHit(1)];
    const result = insertGhostNotes(notes, 0.5, () => 0.1); // 0.1 < 0.5 -> fires

    expect(result).toHaveLength(2);
    const ghost = result.find((n) => n.startBeat === 0.75)!;
    expect(ghost).toMatchObject({ pitch: SNARE_PITCH, startBeat: 0.75 });
    expect(ghost.velocity).toBeLessThan(notes[0].velocity);
  });

  test("skips insertion when the draw doesn't beat the probability", () => {
    const notes = [snareHit(1)];
    expect(insertGhostNotes(notes, 0.5, () => 0.9)).toEqual(notes); // 0.9 >= 0.5 -> no ghost
  });

  test("never inserts for a non-snare hit", () => {
    const notes = [{ pitch: KICK_PITCH, startBeat: 1, durationBeats: 0.1, velocity: 85 }];
    expect(insertGhostNotes(notes, 1, () => 0)).toEqual(notes);
  });

  test("skips a ghost position that would fall before beat 0", () => {
    const notes = [snareHit(0.1)]; // ghost would land at -0.15
    expect(insertGhostNotes(notes, 1, () => 0)).toEqual(notes);
  });

  test("skips a ghost position already occupied by another snare hit (e.g. a fill's own sixteenth-note roll)", () => {
    const notes = [snareHit(1), { pitch: SNARE_PITCH, startBeat: 0.75, durationBeats: 0.1, velocity: 90 }];
    const result = insertGhostNotes(notes, 1, () => 0);
    expect(result.filter((n) => n.startBeat === 0.75)).toHaveLength(1); // the pre-existing hit only, no doubled-up ghost
  });

  test("still inserts a ghost note even when a different drum voice (e.g. a kick) already occupies that beat", () => {
    const notes = [snareHit(1), { pitch: KICK_PITCH, startBeat: 0.75, durationBeats: 0.1, velocity: 90 }];
    const result = insertGhostNotes(notes, 1, () => 0);
    expect(result).toHaveLength(3); // the kick and the ghost snare sound together, not in conflict
    expect(result.filter((n) => n.startBeat === 0.75)).toHaveLength(2);
  });

  test("evaluates each snare hit independently against its own random draw", () => {
    const notes = [snareHit(1), snareHit(5)];
    let call = 0;
    const draws = [0.9, 0.1]; // first hit doesn't fire, second does
    const random = () => draws[call++];

    const result = insertGhostNotes(notes, 0.5, random);
    expect(result).toHaveLength(3);
    expect(result.some((n) => n.startBeat === 0.75)).toBe(false);
    expect(result.some((n) => n.startBeat === 4.75)).toBe(true);
  });
});
