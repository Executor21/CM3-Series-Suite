# Resolution patch: how the machine code was made and checked

* `generate_caves.py` (needs `pip install keystone-engine`) assembles the small pieces of code that the patch puts in the new
  `.cm3res` section and writes `src/patcher-core/resolutionCaves.json` (the numbers that change per resolution are marked
  with placeholders).
* `emu.py` / `emu2.py` (need `pip install unicorn pefile`) run the patched exes' new code in a CPU emulator: the mouse mapping, the
  window `Blt`, the full screen `BltFast` -> `Blt` call and the small hooks are checked against the formulas on all three games.
  Create the patched exes with `src/patcher-core/resolution.js` and list them in a `tests.json` of `[game, path, hookOffsets, width, height]`.

Nothing here could be run in the real games (no Windows): this is the reason the patch is marked experimental.
