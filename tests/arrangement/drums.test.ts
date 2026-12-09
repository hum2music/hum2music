import type { ChordEvent } from "@hum2music/core";
import { describe, expect, test } from "bun:test";
import { CLOSED_HIHAT_PITCH, generateDrumArrangement, KICK_PITCH, SNARE_PITCH } from "@hum2music/arrangement";

function chord(symbol: string, startBeat: number): ChordEvent {
  return { symbol, startBeat, durationBeats: 4, confidence: 1 };
}

describe("generateDrumArrangement", () => {
  test("produces the basic 4/4 backbeat: kick on 1 & 3, snare on 2 & 4, 8th-note hi-hat", () => {
    const notes = generateDrumArrangement([chord("C", 0)]);

    const kicks = notes.filter((n) => n.pitch === KICK_PITCH).map((n) => n.startBeat);
    const snares = notes.filter((n) => n.pitch === SNARE_PITCH).map((n) => n.startBeat);
    const hihats = notes.filter((n) => n.pitch === CLOSED_HIHAT_PITCH).map((n) => n.startBeat);

    expect(kicks.sort((a, b) => a - b)).toEqual([0, 2]);
    expect(snares.sort((a, b) => a - b)).toEqual([1, 3]);
    expect(hihats).toHaveLength(8);
    expect(hihats.sort((a, b) => a - b)).toEqual([0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5]);
  });

  test("repeats the pattern once per bar", () => {
    const notes = generateDrumArrangement([chord("C", 0), chord("F", 4)]);
    expect(notes.filter((n) => n.pitch === KICK_PITCH)).toHaveLength(4);
    expect(notes.filter((n) => n.startBeat >= 4)).toHaveLength(12);
  });

  test("sparse density plays a half-time feel: kick on 1 only, snare on 3 only, quarter-note hi-hat", () => {
    const notes = generateDrumArrangement([chord("C", 0)], { density: "sparse" });

    expect(notes.filter((n) => n.pitch === KICK_PITCH).map((n) => n.startBeat)).toEqual([0]);
    expect(notes.filter((n) => n.pitch === SNARE_PITCH).map((n) => n.startBeat)).toEqual([2]);
    expect(notes.filter((n) => n.pitch === CLOSED_HIHAT_PITCH)).toHaveLength(4);
  });

  test("the hi-hat - the part playing on every eighth note - stays notably quieter than kick and snare", () => {
    const notes = generateDrumArrangement([chord("C", 0)]);

    const kickVelocity = notes.find((n) => n.pitch === KICK_PITCH)!.velocity;
    const snareVelocity = notes.find((n) => n.pitch === SNARE_PITCH)!.velocity;
    const hihatVelocity = notes.find((n) => n.pitch === CLOSED_HIHAT_PITCH)!.velocity;

    expect(kickVelocity).toBeLessThanOrEqual(90);
    expect(snareVelocity).toBeLessThanOrEqual(90);
    expect(hihatVelocity).toBeLessThan(Math.min(kickVelocity, snareVelocity));
  });

  test("replaces the last beat of a section's final bar with a crescendoing snare-roll fill", () => {
    const chords = [chord("C", 0), chord("F", 4)];
    const sections = [{ label: "A", startBarIndex: 0, barCount: 1 }];

    const notes = generateDrumArrangement(chords, { sections });

    const fillBarSnares = notes
      .filter((n) => n.pitch === SNARE_PITCH && n.startBeat >= 3 && n.startBeat < 4)
      .sort((a, b) => a.startBeat - b.startBeat);
    expect(fillBarSnares.map((n) => n.startBeat)).toEqual([3, 3.25, 3.5, 3.75]);
    for (let i = 1; i < fillBarSnares.length; i++) {
      expect(fillBarSnares[i].velocity).toBeGreaterThan(fillBarSnares[i - 1].velocity);
    }
    expect(notes.some((n) => n.pitch === CLOSED_HIHAT_PITCH && n.startBeat >= 3 && n.startBeat < 4)).toBe(false);

    const nonFillBarSnares = notes.filter((n) => n.pitch === SNARE_PITCH && n.startBeat >= 4);
    expect(nonFillBarSnares.map((n) => n.startBeat).sort((a, b) => a - b)).toEqual([5, 7]);
  });

  test("a section-final bar in sparse density also gets the fill instead of its usual sparse hits", () => {
    const chords = [chord("C", 0)];
    const sections = [{ label: "A", startBarIndex: 0, barCount: 1 }];

    const notes = generateDrumArrangement(chords, { density: "sparse", sections });

    expect(notes.filter((n) => n.pitch === SNARE_PITCH)).toHaveLength(4);
    expect(notes.some((n) => n.pitch === CLOSED_HIHAT_PITCH && n.startBeat === 3)).toBe(false);
  });

  test("only the section's own final bar gets a fill - earlier bars in the same section stay normal", () => {
    const chords = [chord("C", 0), chord("F", 4)];
    const sections = [{ label: "A", startBarIndex: 0, barCount: 2 }];

    const notes = generateDrumArrangement(chords, { sections });
    const snares = notes.filter((n) => n.pitch === SNARE_PITCH).map((n) => n.startBeat);

    expect(snares.filter((beat) => beat < 4).sort((a, b) => a - b)).toEqual([1, 3]);
    expect(snares.filter((beat) => beat >= 4).sort((a, b) => a - b)).toEqual([5, 7, 7.25, 7.5, 7.75]);
  });
});
