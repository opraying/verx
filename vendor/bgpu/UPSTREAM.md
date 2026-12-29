# bgpu, taken in

`https://github.com/Joseluk/bgpu`, commit `7bcc2f3e5b127e0bac513595fb6d5782a4a56893`, the folders of `pkg/` as they are.
MIT, see `LICENSE` and `THIRD-PARTY-NOTICES.md`. A port of wgpu and naga to Blood.

It is here and not fetched because Blood lets no fetched package use `std.Unsafe`.

Only `graphics/webgpu_bgpu` uses it. Apps and other packages use `graphics/webgpu`.

## What we changed

What is of use to all goes upstream as well.

- `bgpu-metal/support.blood`: AppKit need not be there.
- `bgpu-hal/metal`: `isLowPower`, `isHeadless`, `setDisplaySyncEnabled:` and `occlusionState` are asked only of what knows them, for
  iOS has none of them.

- `bgpu-hal/metal/capabilities.blood`: `isDepth24Stencil8PixelFormatSupported` is asked only of the GPUs of a Mac. A real iPhone or iPad does not
  know it and ends the app; a simulator does, as it draws with the GPU of the Mac.
- `package.blood`: no `Env`. Only what reads the settings of wgpu from the environment needs it, which we never call, and every
  app would have to allow it.
- `bgpu-vk/loader.blood`: Android calls the library `libvulkan.so`.
- `bgpu-vk/support_tests.blood`: macOS has no `libc.so.6` to try, so that half of the test is left out there.
- `bgpu-hal/vulkan/instance.blood`: asks for the surfaces of Android too, which Blood counts as Linux.
