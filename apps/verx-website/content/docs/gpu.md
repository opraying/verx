---
title: GPU and shaders
category: Interface
order: 8
description: WebGPU on every system and in browsers that have it, and shaders that the compiler checks.
---
There is one API for the GPU, that of WebGPU, and shaders are WGSL. It is Metal on the systems of Apple, Direct3D 12 on Windows, Vulkan on Linux and Android, and in a browser its own WebGPU.

## A view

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

`u.gpu` is a view like any other: classes give it its size and corners, and others lie over it. It is declared anew each time, and only what is different is done. `animate` draws it with each frame of the display, without a turn of the app.

What the shader is told is a struct. The WGSL for it is written from that, and the shader is read by the compiler together with it. A name or a type that does not fit is a mistake when you build, with the line of the shader:

```text
error: invalid field accessor `sped`
3 │     return vec4f(params.tint * params.sped, 1.0);
  │                                       ^^^^ invalid accessor
```

## More than one color for each point

`wgsl.Program` is for vertices and for computing. Each field is in the code under its own name; nobody writes a binding, a layout or an offset.

| Field | In the shader |
| --- | --- |
| `Uniform<T>` | `var<uniform> name: T` |
| `Reads<T>`, `Writes<T>` | `var<storage> name: array<T>` |
| `Vertices<T>`, `Instances<T>` | The function for the vertices takes a `T` |
| `Picture`, `webgpu.Sampler` | `texture_2d<f32>`, `sampler` |

The page *Particles* of the gallery uses all of it: twenty thousand of them, moved and drawn by the GPU.

## Without a view

`webgpu.Device` works without a window, to compute. It writes down what is asked of it and hands all of it over at once, when it is told to or when something is read.

## In an app

The library that talks to the GPU makes a program about 6.7 MB larger, so an app that does not want it does not get it. One that does provides it where it starts:

```blood
provide { ui_appkit.AppKit, std.Log.Null, webgpu_bgpu.Kit, webgpu_bgpu.Native, ui_webgpu.Painted } { … }
```

## Where it works

macOS, iOS, Android, Windows and Linux, and browsers that have WebGPU: the planet at the foot of this page is drawn that way. `u.has_gpu()` says whether there is one, so that something else can stand in its place. On Linux each picture is copied from the GPU to the window, since GTK has no place for a picture of somebody else.

For charts and drawings that need no shader there is `u.canvas`, which draws lines, shapes and text on every system, also in a browser. This line is one, and `u.going` takes it from one shape to the next:

```blood live wave
```