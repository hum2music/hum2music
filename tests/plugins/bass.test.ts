import { KICK_PITCH } from "@hum2music/arrangement";
import { describe, expect, test } from "bun:test";
import { bassInstrumentPlugin } from "@hum2music/instrument-bass";
import { createTestContext, validateInstrument } from "@hum2music/testing";

describe("bassInstrumentPlugin", () => {
  test("registers a valid, monophonic InstrumentDefinition and matching arranger", async () => {
    const context = createTestContext();
    bassInstrumentPlugin.register(context);

    const definition = context.instruments.get("bass");
    expect(definition).toBeDefined();
    expect(definition!.polyphony).toBe(1);
    expect(validateInstrument(definition!)).toEqual([]);

    const arranger = context.arrangers.list().find((a) => a.instrumentId === "bass")!;
    const notes = await arranger.arrange({
      melody: [],
      chords: [{ symbol: "C", startBeat: 0, durationBeats: 4, confidence: 1 }],
      bpm: 120,
      sections: [],
      instrument: definition!,
      otherTracks: new Map(),
      seed: 42,
    });
    expect(notes.length).toBeGreaterThan(0);
  });

  test("syncs to an already-arranged drum track's kicks via otherTracks", async () => {
    const context = createTestContext();
    bassInstrumentPlugin.register(context);

    const definition = context.instruments.get("bass")!;
    const arranger = context.arrangers.list().find((a) => a.instrumentId === "bass")!;
    const chords = [{ symbol: "C", startBeat: 0, durationBeats: 4, confidence: 1 }];

    const oneKickPerBar = [{ pitch: KICK_PITCH, startBeat: 0, durationBeats: 0.1, velocity: 85 }];
    const notes = await arranger.arrange({
      melody: [],
      chords,
      bpm: 120,
      sections: [],
      instrument: definition,
      otherTracks: new Map([["drums", oneKickPerBar]]),
      seed: 42,
    });

    const heldRootNote = notes.find((n) => n.startBeat === 0)!;
    expect(heldRootNote.durationBeats).toBe(3); // held through beat 3, no second kick to sync to
  });
});
