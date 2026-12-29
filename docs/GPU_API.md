# The GPU

One API for every system: that of WebGPU, with the names of the standard in the case of Blood. Shaders are WGSL. What it becomes is the
matter of a backend: Metal on Apple's systems, Vulkan or Direct3D 12 elsewhere, and in a browser what the browser has.

| Package | What it is |
|---|---|
| `graphics/webgpu` | The API. It depends on nothing, and needs no rights. `Gpu.Fake` is there for tests |
| `graphics/wgsl` | Shaders the compiler checks, with structs for what goes into them |
| `graphics/webgpu_bgpu` | `webgpu.Gpu` over [bgpu](../vendor/bgpu/UPSTREAM.md) |
| `ui/webgpu` | Draws the views of `Ui.gpu`, on any system and with any `webgpu.Gpu` |
| `hosts/web/ui/src/gpu.ts` | Draws them in a browser, with its own WebGPU |

## A view

```blood
let wrong = u.gpu("w-full h-60 rounded-xl") { mut g =>
    g.effect(PLASMA, webgpu.Data.new().f32(speed))
    g.animate()
}
```

It is a view like any other: a class gives it size, corners and place, and other views lie over it. It is declared anew each time, and
only what is different is done. `animate` draws it with every frame of the display, without the app running.

- `effect` works out the color of every point. The code may use `canvas.size`, `canvas.scale` and `canvas.time`.
- `once` makes something and keeps it under a key: pipelines, textures. `buffer` keeps bytes and writes them when they are others.
- `pass` draws with a `RenderPass` of WebGPU. `attachment` gives it depth, or several samples a pixel, always as large as the view.
- The answer is what was wrong, with the line of the shader. The picture stays as it was until then.
- `u.has_gpu()` says whether there is one.

The app provides it, or goes without and does not carry the library:

```blood
provide { std.Unsafe, ui_appkit.Kit } {
    provide { ui_appkit.AppKit, std.Log.Null, webgpu_bgpu.Kit, webgpu_bgpu.Native, ui_webgpu.Painted } { … }
}
```

`Kit` is what may call C, which only the root of an app can allow. On iOS the root is `app_main`, and the page provides
`webgpu_bgpu.Native` with `needs { webgpu_bgpu.Engine }`: see `apps/gallery/cmd/ios`. On Android all of it is in
`app_main`: see `apps/gallery/cmd/android`.

The order matters: `Painted` goes over the platform and the GPU. The library makes a program about 6.7 MB larger (`ui_playground` on macOS:
9.1 MB before, 15.7 MB with it).

## Typed shaders

With `graphics/wgsl`, what a shader is told is a struct. The WGSL for it is written from that, and the compiler reads the shader
with it, by the same code that reads it for the GPU. So a name or a type that does not fit is a mistake of the build:

```text
error: invalid field accessor `sped`
3 │     return vec4f(params.tint * params.sped, 1.0);
  │                                       ^^^^ invalid accessor
```

`wgsl.Effect` is the color of every point. The fields are `params` there:

```blood
@derive(Copy, wgsl.Data, wgsl.Effect)
@wgsl.Effect(code: r#"
@fragment fn main(@builtin(position) at: vec4f) -> @location(0) vec4f {
    return vec4f(params.tint * sin(at.x / canvas.size.x + canvas.time * params.speed), 1.0);
}
"#)
struct Wave { tint: wgsl.Vec3f, speed: f32 }

u.gpu("w-full h-60") { mut g => wgsl.paint(mut g, Wave { tint, speed: 1.0 }); g.animate() }
```

`wgsl.Program` is for everything else. Each field is in the code under its name; nobody writes a binding, a layout or an offset:

```blood
@derive(Copy, wgsl.Data) struct Ball { at: wgsl.Vec2f, speed: wgsl.Vec2f }

@derive(Copy, wgsl.Program)
@wgsl.Program(code: r#"
@compute @workgroup_size(64) fn step(@builtin(global_invocation_id) id: vec3u) {
    if id.x < arrayLength(&balls) { balls[id.x].at += balls[id.x].speed * 0.01; }
}
"#)
struct Step { balls: wgsl.Writes<Ball> }

let balls: wgsl.Store<Ball> = wgsl.room(mut g, "balls", 20_000)
let step = wgsl.works(mut g, Step { balls: balls.writes() })
g.compute() { mut p => step.run(mut p, 313) }
```

| Field | In the shader |
|---|---|
| `Uniform<T>` | `var<uniform> name: T`; `wgsl.moment(g)` is the one with the size and the time |
| `Reads<T>`, `Writes<T>` | `var<storage> name: array<T>` |
| `Vertices<T>`, `Instances<T>` | The function for the vertices takes a `T` |
| `Picture`, `webgpu.Sampler` | `texture_2d<f32>`, `sampler` |

- `uniform`, `store` and `room` make them on a `Canvas` or a `Device`; one `Store` can be written by a program and drawn by another.
- `draws` and `works` make a program ready; `wgsl.read` copies an array back into structs.
- A struct has `f32`, `u32`, `i32`, `wgsl.Vec2f` and the like, `Mat4f`, `Atomic`, and other such structs. Not yet: arrays of a fixed length,
  packed formats for vertices, storage textures, more than one group.
- Only what every device has may be used. The checker is part of the build, not of the program, which does not get larger.
- The code is WGSL, not Blood: Blood has no operators for types of one's own, so `a * b + c` of vectors could not be written in it.

The Particles page of `ui_gallery` is an example of all of it.

## Without a view

```blood
let d = webgpu.Device.new("sums")
let code = d.create_shader_module(SOURCE)
let twice = d.create_compute_pipeline(module: code)
…
d.submit([e.finish()])
let numbers = webgpu.f32s_of(d.read_buffer(out)?)
```

A `Device` writes down what is asked of it, and hands all of it over at once: at `flush`, or when something is read. In a browser that
is one call instead of hundreds. So a mistake is told by `flush`, not by the line that made it.

## For a platform

A `ui_host.Platform` makes a view for the kind `ui_host.GPU` and answers `gpu_ground`, the surface and its size in pixels, and
`gpu_in_sight`. Its loop calls `Window.play_gpu` once for every frame of the display while `Platform.gpu_plays` is true.

On AppKit and UIKit the surface is a `CAMetalLayer` that is shown in the transaction of the other views, so that a view and its picture change
their size together. On WinUI it is a `SwapChainPanel`, which only Direct3D 12 can draw in, so nothing else is looked for on Windows. GTK has
no place in a window for a picture of somebody else: the ground is `Memory`, and the platform takes each picture with `gpu_show`. That costs a
copy from the GPU and one back to it for every frame. To be done: memory that both have (`GdkDmabufTextureBuilder`, GTK 4.14), and this as it is
where that is not possible. It needs a Linux with a real GPU to be tried; the one we have draws on the processor. On Android it is the window of a `TextureView`, which is there only once the view is on the
screen, and may be another one later: `gpu_ground` is asked again with every frame. Nothing is drawn that is scrolled away, in a window that others cover, or by an app that is not in front.

## Where it works

| | macOS | iOS | Android | Windows | Linux | Web |
|---|---|---|---|---|---|---|
| `webgpu.Device` | yes | yes | yes | yes | yes | no |
| `Ui.gpu` | yes | yes | yes | yes | yes | where the browser has WebGPU |

In a browser the app provides nothing: the page draws the views (`hosts/web/ui/src/gpu.ts`), and `has_gpu` is false where the browser has none, as on a page
that was written beforehand until the app is there. Which browsers have it, and how much a frame may do: `hosts/web/README.md`. "No" means that no app can
provide a `webgpu.Gpu` there yet.
