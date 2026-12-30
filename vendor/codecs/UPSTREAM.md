# Codecs of film and of WebP, and drawings in SVG, taken in

All are pure Blood and MIT, see the `LICENSE` beside each. They are here and not fetched because we change them and leave out most of one.
`graphics/decoding` uses the decoders, for pictures: AVIF is one picture of AV1, and HEIC one or many of HEVC.

HEVC is covered by patents, whoever wrote the decoder. Whether apps may ship it is still to be decided; without `transfuse`, HEIC goes to the system.

## `av1dec`

`https://github.com/HarjjotSinghh/bloodmpeg`, commit `7da0dbe1dbbc7443e683724c961edd4d122f67f5`, the folder `av1dec`.

- Pictures without color, which is how AVIF keeps its alpha: `obu`, `header`, `block`, `whole`.
- `Picture` says its primaries, transfer and matrix.
- 4:2:2, 4:4:4 and twelve bits, and pictures in several layers, of which the last one is taken; `Decoder.at` for another operating point. Films
  that are not 4:2:0 of 8 or 10 bits are refused, and so are copies from within a picture of twelve bits.
- Speed, with the same samples: `symbol` keeps its window in a local while `coef` reads levels, which have their places from a table and both
  contexts from one sum; `deblock` filters four lines at once, in place where there is one thread; `transform` works on vectors; only the
  quantizer matrices that a frame needs are made. `lanes.blood` has small functions that the standard library's calls were not inlined for.
- `Picture.bytes`: the samples without a copy.
- `intra.blood`: the predictions of Paeth and of angles from 90° to 180° work on vectors. `graphics/av1enc`, which is ours, uses the predictions, the
  tables and the inverse transforms from here.

## `webp`, `vp8enc`, `vp8dec`

From the same place and commit, the folders of the same names. `graphics/encoding` writes WebP with the first two; `vp8dec` is only for tests.

- `vp8enc`: prices of small levels from a table, blocks copied by rows, vectors in the transforms, and the first of two rounds only roughly.
- `vp8dec`: vectors in the predictions and transforms (`lanes.blood`), and `predict_with`, which gets the means of the edge.
- `webp/file.blood`: `still_with`, a file with an ICC profile.

## `transfuse`

`https://github.com/oglassdev/transfuse`, commit `c250ee5d17497807ab156f7937e156839c7afdaf`, of `src` the folders `bits`, `hevc` but for `hevc/encode`, `mc`, `media` and
`pipeline`. H.264, the encoders and the program are left out.

- `pipeline/ticket.blood`: no `Scratch.span`, which only H.264 used.
- `media/canvas.blood`: `Decoded.copy_bytes`, a plane straight to where it is wanted, and `Decoded.copy_samples` with all of its bits.
- `mc/lanes.blood`: `clip`, and the smaller and the larger of two vectors, for the same reason as in `av1dec`.
- `hevc/decode/colour_planes_tests.blood`: has `write_pps` of the encoder itself.

## `svg`

`https://github.com/anomalyco/blood`, tag `v0.0.25`, commit `427981f4d5a53da52eaa1f70b75170bd23c2de46`, the folder `pkg/svg`. It comes with Blood; `graphics/decoding` draws SVG
files with this copy.

- `gradient.blood`: `<radialGradient>`, with a focus, percentages, `href` and all three ways to go on. A `LinearGradient` may be one, and `GradShader` too.
- `raster.blood`: `raster_fill_radial_rows`, which reckons each pixel by itself.
- `svg.blood`: reads them. Where a gradient goes is taken over with `href` only from one of the same kind.
- Its tests are left out, but for those of the above. At a new version: copy them too and run them once.
