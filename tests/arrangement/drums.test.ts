import type { ChordEvent, NoteEvent } from "@hum2music/core";
import { describe, expect, test } from "bun:test";
import { CLOSED_HIHAT_PITCH, generateDrumArrangement, KICK_PITCH, SNARE_PITCH } from "@hum2music/arrangement";

function chord(symbol: string, startBeat: number): ChordEvent {
  return { symbol, startBeat, durationBeats: 4, confidence: 1 };
}

function melodyNote(startBeat: number): NoteEvent {
  return { pitch: 60, startBeat, durationBeats: 1, velocity: 90 };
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

  test("drops the hi-hat to quarter notes for a bar where the melody moves sparsely", () => {
    const sparseMelody = [melodyNote(0), melodyNote(2)]; // 2 onsets in the bar, at/below the threshold
    const notes = generateDrumArrangement([chord("C", 0)], { melody: sparseMelody });

    const hihats = notes.filter((n) => n.pitch === CLOSED_HIHAT_PITCH).map((n) => n.startBeat);
    expect(hihats.sort((a, b) => a - b)).toEqual([0, 1, 2, 3]);
  });

  test("keeps the hi-hat at eighth notes for a bar where the melody moves densely", () => {
    const denseMelody = [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5].map(melodyNote); // 8 onsets, well above the threshold
    const notes = generateDrumArrangement([chord("C", 0)], { melody: denseMelody });

    const hihats = notes.filter((n) => n.pitch === CLOSED_HIHAT_PITCH).map((n) => n.startBeat);
    expect(hihats.sort((a, b) => a - b)).toEqual([0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5]);
  });

  test("without a melody, keeps the original always-eighth-note hi-hat (backward compatible)", () => {
    const notes = generateDrumArrangement([chord("C", 0)]);
    expect(notes.filter((n) => n.pitch === CLOSED_HIHAT_PITCH)).toHaveLength(8);
  });

  test("melody density is judged per bar, independently - a sparse bar next to a dense one each get their own hi-hat", () => {
    const sparseMelody = [melodyNote(0)]; // bar 0: 1 onset -> quarter
    const denseMelody = [4, 4.5, 5, 5.5, 6, 6.5, 7, 7.5].map(melodyNote); // bar 1: 8 onsets -> eighth
    const notes = generateDrumArrangement([chord("C", 0), chord("F", 4)], { melody: [...sparseMelody, ...denseMelody] });

    const hihats = notes.filter((n) => n.pitch === CLOSED_HIHAT_PITCH).map((n) => n.startBeat);
    expect(hihats.filter((beat) => beat < 4)).toHaveLength(4);
    expect(hihats.filter((beat) => beat >= 4)).toHaveLength(8);
  });

  test("a section repeated more than any other gets chorus-like density: eighth hi-hat and louder hits, even with a sparse melody", () => {
    const chords = [chord("C", 0), chord("F", 4), chord("C", 8)];
    const sections = [
      { label: "A", startBarIndex: 0, barCount: 1 },
      { label: "B", startBarIndex: 1, barCount: 1 },
      { label: "B", startBarIndex: 2, barCount: 1 },
    ];
    const sparseMelody = [melodyNote(8)]; // bar 2 (the repeated "B" section): 1 onset, would normally be quarter

    const notes = generateDrumArrangement(chords, { sections, melody: sparseMelody });

    const chorusBarHihats = notes.filter((n) => n.pitch === CLOSED_HIHAT_PITCH && n.startBeat >= 8 && n.startBeat < 12);
    expect(chorusBarHihats.length).toBeGreaterThan(4);

    const normalKick = notes.find((n) => n.pitch === KICK_PITCH && n.startBeat === 0)!.velocity;
    const chorusKick = notes.find((n) => n.pitch === KICK_PITCH && n.startBeat === 8)!.velocity;
    expect(chorusKick).toBeGreaterThan(normalKick);
  });

  test("a first section that never repeats gets intro-like density: quarter hi-hat, one kick per bar, quieter hits", () => {
    const chords = [chord("C", 0), chord("F", 4), chord("C", 8)];
    const sections = [
      { label: "A", startBarIndex: 0, barCount: 1 },
      { label: "B", startBarIndex: 1, barCount: 1 },
      { label: "B", startBarIndex: 2, barCount: 1 },
    ];

    const notes = generateDrumArrangement(chords, { sections });

    const introBarHihats = notes.filter((n) => n.pitch === CLOSED_HIHAT_PITCH && n.startBeat >= 0 && n.startBeat < 4);
    expect(introBarHihats).toHaveLength(3);
    expect(notes.filter((n) => n.pitch === KICK_PITCH && n.startBeat >= 0 && n.startBeat < 4)).toHaveLength(1);

    const normalKick = notes.find((n) => n.pitch === KICK_PITCH && n.startBeat === 4)!.velocity;
    const introKick = notes.find((n) => n.pitch === KICK_PITCH && n.startBeat === 0)!.velocity;
    expect(introKick).toBeLessThan(normalKick);
  });

  test("the first section stays intro-like even when its own label repeats the most later (e.g. A/B/A/A)", () => {
    const chords = [chord("C", 0), chord("F", 4), chord("C", 8), chord("C", 12)];
    const sections = [
      { label: "A", startBarIndex: 0, barCount: 1 },
      { label: "B", startBarIndex: 1, barCount: 1 },
      { label: "A", startBarIndex: 2, barCount: 1 },
      { label: "A", startBarIndex: 3, barCount: 1 },
    ];

    const notes = generateDrumArrangement(chords, { sections });

    // The opening bar (first "A") must stay intro-like, not get swept into "chorus" just
    // because "A" is the most-repeated label overall.
    expect(notes.filter((n) => n.pitch === CLOSED_HIHAT_PITCH && n.startBeat >= 0 && n.startBeat < 4)).toHaveLength(3);
    expect(notes.filter((n) => n.pitch === KICK_PITCH && n.startBeat >= 0 && n.startBeat < 4)).toHaveLength(1);

    // The later "A" bars are neither the intro nor a distinct repeated section (their label
    // is the same as the intro's), so they stay at normal density - each is also a
    // single-bar section's final bar here, so its last beat is a fill rather than hi-hat/snare.
    expect(notes.filter((n) => n.pitch === CLOSED_HIHAT_PITCH && n.startBeat >= 8 && n.startBeat < 12)).toHaveLength(6);
    expect(notes.filter((n) => n.pitch === KICK_PITCH && n.startBeat >= 8 && n.startBeat < 12)).toHaveLength(2);
  });

  test("a single-section song still gets the intro treatment for its one and only section", () => {
    const chords = [chord("C", 0), chord("F", 4)];
    const sections = [{ label: "A", startBarIndex: 0, barCount: 2 }];

    const notes = generateDrumArrangement(chords, { sections });

    expect(notes.filter((n) => n.pitch === KICK_PITCH)).toHaveLength(2);
    expect(notes.filter((n) => n.pitch === CLOSED_HIHAT_PITCH && n.startBeat < 4)).toHaveLength(4);
  });

  test("without sections, there is no chorus/intro role to apply (unaffected, as before)", () => {
    const notes = generateDrumArrangement([chord("C", 0)]);
    expect(notes.filter((n) => n.pitch === CLOSED_HIHAT_PITCH)).toHaveLength(8);
    expect(notes.filter((n) => n.pitch === KICK_PITCH)).toHaveLength(2);
  });

  test("at a density exactly between the eighth and quarter targets, syncopated (off-beat) melody accents break the tie toward eighth", () => {
    // 4 onsets lands the density score exactly on the tie point between the two candidates
    // (see HIHAT_REPETITION_VARIETY_PENALTY's comment in drums.ts for why that's a real tie).
    // All four land on the "and" of a beat, so only the off-beat accent term can decide it.
    const syncopatedMelody = [melodyNote(0.5), melodyNote(1.5), melodyNote(2.5), melodyNote(3.5)];
    const onBeatMelody = [melodyNote(0), melodyNote(1), melodyNote(2), melodyNote(3)];

    const syncopatedNotes = generateDrumArrangement([chord("C", 0)], { melody: syncopatedMelody });
    const onBeatNotes = generateDrumArrangement([chord("C", 0)], { melody: onBeatMelody });

    expect(syncopatedNotes.filter((n) => n.pitch === CLOSED_HIHAT_PITCH)).toHaveLength(8); // eighth: off-beat accents win the tie
    expect(onBeatNotes.filter((n) => n.pitch === CLOSED_HIHAT_PITCH)).toHaveLength(4); // quarter: tie with no signal defaults to the sparser pattern
  });

  test("consecutive tied-density bars alternate hi-hat patterns instead of repeating the same one every time", () => {
    // Every bar sits exactly at the tie point (4 onsets, on-beat - no syncopation signal), so
    // only the repetition-variety penalty decides each bar's pattern after the first.
    const onBeatMelodyPerBar = [melodyNote(0), melodyNote(1), melodyNote(2), melodyNote(3)];
    const chords = [chord("C", 0), chord("F", 4)];
    const melody = [...onBeatMelodyPerBar, ...onBeatMelodyPerBar.map((n) => ({ ...n, startBeat: n.startBeat + 4 }))];

    const notes = generateDrumArrangement(chords, { melody });
    const bar0Hihats = notes.filter((n) => n.pitch === CLOSED_HIHAT_PITCH && n.startBeat < 4);
    const bar1Hihats = notes.filter((n) => n.pitch === CLOSED_HIHAT_PITCH && n.startBeat >= 4);

    expect(bar0Hihats).toHaveLength(4); // first bar: no prior pattern, tie defaults to quarter
    expect(bar1Hihats).toHaveLength(8); // second bar: same tie, but repeating "quarter" is now penalized -> eighth
  });

  test("a normal bar's repetition penalty compares against the chorus bar actually just played, not a stale normal-bar pattern", () => {
    // Bar 0 ("A") is always intro-like (forced "quarter"). Bar 1-2 ("B", repeated) are
    // chorus-like (forced "eighth"). Bar 3 ("C", never repeated) is a normal, tied-density bar -
    // the immediately preceding pattern was "eighth" (bar 2's chorus), so the tie should resolve
    // to "quarter" to avoid repeating it, even though no normal bar has run yet in this song.
    const onBeatMelodyPerBar = [melodyNote(0), melodyNote(1), melodyNote(2), melodyNote(3)];
    const chords = [chord("C", 0), chord("F", 4), chord("G", 8), chord("Am", 12)];
    const sections = [
      { label: "A", startBarIndex: 0, barCount: 1 },
      { label: "B", startBarIndex: 1, barCount: 1 },
      { label: "B", startBarIndex: 2, barCount: 1 },
      { label: "C", startBarIndex: 3, barCount: 1 },
    ];
    const melody = onBeatMelodyPerBar.map((note) => ({ ...note, startBeat: note.startBeat + 12 }));

    const notes = generateDrumArrangement(chords, { sections, melody });
    const normalBarHihats = notes.filter((n) => n.pitch === CLOSED_HIHAT_PITCH && n.startBeat >= 12 && n.startBeat < 16);

    // Bar 3 is also its section's only (and thus final) bar, so its last beat is a fill
    // rather than a hi-hat hit - "quarter" here renders as 3 hits, not the usual 4.
    expect(normalBarHihats).toHaveLength(3); // "quarter" - avoids repeating the chorus bar's "eighth"
  });
});
