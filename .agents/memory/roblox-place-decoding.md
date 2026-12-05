---
name: Roblox place decoding
description: Non-obvious binary format constraint for importing future Roblox place files into the Crossroads web port.
---

The corrected Crossroads `.rbxl` uses compressed binary chunks, including Zstandard compression. The scene converter consumes decoded XML, not raw binary. A legacy Roblox place parser may reject the binary until the chunks are decompressed and normalized; even after decoding, optional modern properties may not be supported by that parser.

Roblox `INST` and `PRNT` reference arrays are interleaved byte lanes with big-endian values, ZigZag-decoded deltas, and cumulative referent IDs. Decode them before relating script instances to their parent parts; the source property order alone does not reveal the map locations of unnamed scripts.

For `CFrame` properties, each instance stores a rotation ID first, followed by nine matrix floats only when that ID is zero; the position vectors follow the full rotation array. `Vector3` and `Color3uint8` arrays are also byte-interleaved, and Roblox floats use a one-bit rotated representation.

**Why:** Directly treating this place as plain XML or relying on an older parser caused import failures; the reconstructed scene data depends on a decoded export.

**How to apply:** For a future updated `.rbxl`, inspect chunk compression first, decode interleaved references, CFrames, and vector properties before converting geometry, then compare scene counts/transforms. If recovering script behavior, decode referents before walking parent links.
