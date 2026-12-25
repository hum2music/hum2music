import { generateBassArrangement } from "@hum2music/arrangement";
import type { Hum2MusicPlugin, InstrumentArranger } from "@hum2music/plugin-api";

const BASS_MIDI_PROGRAM = 33; // GM Electric Bass (finger)
const BASS_MIN_PITCH = 28; // E1
const BASS_MAX_PITCH = 55; // G3

export const bassArranger: InstrumentArranger = {
  id: "@hum2music/instrument-bass/arranger",
  instrumentId: "bass",
  async arrange(context) {
    // Syncs to the drum track's actual kick onsets when it was arranged earlier in this
    // compose() call (i.e. "drums" is listed before "bass" in the requested instruments).
    // Otherwise falls back to generateBassArrangement's default beats-1-and-3 assumption.
    return generateBassArrangement(context.chords, { drumNotes: context.otherTracks.get("drums") });
  },
};

/**
 * Compatibility wrapper registering the existing (pre-plugin-system) bass
 * arranger from @hum2music/arrangement under the new Plugin API (PRD
 * UPDATE_PRD.md §12 "Built-in Plugin Migration").
 */
export const bassInstrumentPlugin: Hum2MusicPlugin = {
  id: "@hum2music/instrument-bass",
  version: "0.1.0",
  apiVersion: "1.0.0",
  register(context) {
    context.instruments.register({
      id: "bass",
      name: "Bass",
      family: "strings",
      pitchRange: { min: BASS_MIN_PITCH, max: BASS_MAX_PITCH },
      polyphony: 1,
      midi: { program: BASS_MIDI_PROGRAM },
    });
    context.arrangers.register(bassArranger);
  },
};
