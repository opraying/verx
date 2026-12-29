---
title: GPU and shaders
category: Interface
order: 8
description: Draw with WebGPU on every system, with WGSL shaders that are checked when you build.
---
Verx has one API for the GPU: WebGPU, with shaders in WGSL. It runs on Metal on Apple platforms, on Direct3D 12 on Windows, on Vulkan on Linux and Android, and on the browser's own WebGPU. Use it for effects, visualizations and compute; for charts and simple drawings, `u.canvas` is easier.

## Draw a shader

```blood whole
namespace waves

@derive(Copy, wgsl.Data, wgsl.Effect)
@wgsl.Effect(code: r#"
@fragment fn main(@builtin(position) at: vec4f) -> @location(0) vec4f {
    return vec4f(params.tint * sin(at.x / canvas.size.x + canvas.time * params.speed), 1.0);
}
"#)
struct Wave { tint: wgsl.Vec3f, speed: f32 }

pub fn wave(mut u: ui.Ui) {
    if !u.has_gpu() { u.col("w-full h-60 rounded-xl bg-panel") { _u => () }; return }
    let wrong = u.gpu("w-full h-60 rounded-xl") { mut g =>
        wgsl.paint(mut g, Wave { tint: wgsl.Vec3f { x: 0.1f32, y: 0.6f32, z: 0.5f32 }, speed: 1.0f32 })
        g.animate()
    }
    if wrong is .Some(why) { u.text(why, "text-sm text-destructive") }
}
```

`u.gpu` is an element like any other: classes give it a size and corners, and you can put text over it. `g.animate()` draws it with every frame of the display without running your view.

The struct is the uniform buffer. Verx generates the WGSL declaration for it, and the compiler checks the shader against it. A mistake is a compile error with the line in the shader:

```text
error: invalid field accessor `sped`
3 │     return vec4f(params.tint * params.sped, 1.0);
  │                                       ^^^^ invalid accessor
```

## Turn it on for an app

The library that talks to the GPU makes a native app about 6.7 MB larger, so it is not included unless you provide it in `cmd/`:

```blood
provide { ui_appkit.AppKit, std.Log.Null, webgpu_bgpu.Kit, webgpu_bgpu.Native, ui_webgpu.Painted } { … }
```

In a browser nothing has to be added.

## Use vertex and compute shaders

`wgsl.Program` describes a pipeline as a struct. Each field appears in the shader under its own name, so there are no binding numbers, layouts or offsets to keep in sync:

| Field | In the shader |
| --- | --- |
| `Uniform<T>` | `var<uniform> name: T` |
| `Reads<T>`, `Writes<T>` | `var<storage> name: array<T>` |
| `Vertices<T>`, `Instances<T>` | The vertex function has a parameter of type `T` |
| `Picture`, `webgpu.Sampler` | `texture_2d<f32>`, `sampler` |

The page *Particles* of the [gallery](/resources) is a complete example: 20,000 particles, moved by a compute shader and drawn with instancing.

## Compute without a view

`webgpu.Device` also works without a window. It records commands and submits them together when you tell it to, or when you read a result.

## Draw lines, shapes and text without a shader

`u.canvas` draws on every system, without the GPU library. This chart uses it, and `u.going` animates it from one shape to the next:

```blood live wave
```

## What differs between systems

| System | |
| --- | --- |
| macOS, iOS, Windows, Android | The GPU draws directly to the screen |
| Linux | Each frame is copied into the window, because GTK 4 has no surface for other renderers |
| Browsers | Only those with WebGPU |

`u.has_gpu()` returns `false` if there is none. Always show something else in that case, as the example does.

## Pitfalls

- **An animation costs energy as long as it is visible.** Leave out `g.animate()` if the picture does not change, and check `u.calm()` for users who want less motion.
- **WGSL is strict about types**: `1` is an integer, `1.0` a float.

## Where to go next

- [Performance](/docs/performance), if frames are late.
- [Motion](/docs/motion): most animations need no shader.
- The packages [webgpu](/api/webgpu) and [wgsl](/api/wgsl) in the reference.
