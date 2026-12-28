# Development Notes

## Transposition-invariant recognition

Tunes are recognised in any key. A tune in D in the index matches when played on an
F flute or an Eb whistle with the same fingering.

### How it works
- The first pass (`rust/src/query/heuristic.rs`) shortlists settings by n-grams of
  intervals between notes, which don't depend on key.
- The second pass (`rust/src/query/mod.rs`, `transpose.rs`) still aligns absolute
  pitches, in the original key plus the 3 transpositions within ±12 semitones whose
  pitch histograms best fit each setting. Transposed matches are scored ×0.97 so the
  original key wins ties, and results report the transposition in semitones.

Normalising contours to a detected key (`rust/src/abc/key_converter.rs`) was
considered and rejected: key detection errors and modal ambiguity (dorian,
mixolydian) would break matching. Trying a few transpositions per setting avoids
key detection entirely and keeps the strictness of absolute-pitch alignment.

## Tuning

The app estimates how far the instrument is from A = 440 Hz across the whole take
and, if it is 20 cents or more off, shifts the pitch boundaries by a third of a
semitone. Before this, an instrument about a quarter-tone off (an Eb whistle 44
cents sharp) was unrecognisable because notes flipped between semitones.

Limitation: one value for the whole take, so it won't follow a player whose pitch
drifts a lot while playing.

## Octaves

- `rust/src/decode/octave.rs` moves the whole transcription down an octave when 85%
  of notes are above E5, because whistles are often heard an octave high. High
  flutes sit near that threshold, so the result can flip octave between checks.
  The ±12 semitone transposition search absorbs this.
- Single notes heard an octave off count as half a match rather than a mismatch.

## Recording length

Recording runs for up to 30 s. From 10 s, the app checks every 2.5 s and stops once
the best match scores at least 0.5 and leads the next tune by at least 0.15. The
console (Verbose level) logs the tuning and the top results at each check.

## Tune index

The index must expand repeats and 1st/2nd endings (done in the AsturTrad builder,
`build_tune_index.py`). Without it, scores drop the longer someone plays, because
they play A A B B while the contour holds A B. Tunes whose ABC repeat marks music21
can't expand keep the unexpanded contour; the builder prints a warning for each.

## Testing

- `cargo run --release --example synthetic_eval -- <index.json>`: simulated queries
  from the index with note errors, transpositions and octave errors. Optimistic,
  useful for comparing changes.
- `cargo run --release --example diagnose_audio -- <index.json> <tune_id> <file.wav>...`:
  contour, top results, score at every transposition and tuning for real recordings.
- Still missing: a set of real recordings labelled by tune, to tune the thresholds
  above on real data.
