// What `Ui.gpu` shows, drawn by the browser's own WebGPU: graphics/webgpu has the words of the same specification, so each goes over as it is. The rules of who is drawn when are those of
// ui/webgpu. Commands are kept and drawn again with every frame of the display while they go on; the app is not asked for that.
import type { Page } from './page.ts'
import { once, refusal, toilOf } from './toil.ts'
import { type Node, number } from './tree.ts'
import type { UiHostGpuHere, WebgpuBindingType, WebgpuBlendComponent, WebgpuCommand, WebgpuFrame, WebgpuId, WebgpuOp, WebgpuRows, WebgpuStencilFaceState, WebgpuTextureFormat, WebgpuTextureSpot } from './wire.gen.ts'

/** The numbers of what a canvas has by itself: its picture, and the buffer with its size and the time. */
const VIEW = 1, NOW = 2
const UNIFORM = 0x40, COPY_DST = 0x8, RENDER_ATTACHMENT = 0x10

/** How long it is until another device is asked for when one was lost, in milliseconds: after sleep or a new driver the first one does. Where it is lost again and again the page goes on without. */
const AGAIN = [500, 2000, 8000]
/** One that lasted this long was a good one, and the next loss is a new one. */
const LASTED = 60_000

/** `OneMinusSrcAlpha` is `one-minus-src-alpha`. */
const word = <T extends string>(x: string): T => x.replace(/\B[A-Z]/g, c => '-' + c).toLowerCase() as T
/** `D2Array` is `2d-array`. */
const dimension = <T extends string>(x: string): T => x.replace(/^D(\d)/, '$1d').replace(/\B[A-Z]/g, c => '-' + c).toLowerCase() as T
const vertex = (x: string) => x.replace(/_/g, '-').replace('Bgra', '-bgra').toLowerCase() as GPUVertexFormat
const format = (x: WebgpuTextureFormat): GPUTextureFormat => x === 'Canvas' ? navigator.gpu.getPreferredCanvasFormat() : x.replace(/(Srgb|Stencil8)$/, (s, _, at) => at ? '-' + s : s).toLowerCase() as GPUTextureFormat
const rows = (x: WebgpuRows) => ({ offset: Number(x.offset), bytesPerRow: x.bytes_per_row, ...x.rows_per_image !== null && { rowsPerImage: x.rows_per_image } })
const extent = (x: { width: number, height: number, depth_or_array_layers: number }) => ({ width: x.width, height: x.height, depthOrArrayLayers: x.depth_or_array_layers })
const blend = (x: WebgpuBlendComponent) => ({ srcFactor: word<GPUBlendFactor>(x.src_factor), dstFactor: word<GPUBlendFactor>(x.dst_factor), operation: word<GPUBlendOperation>(x.operation) })
const stencil = (x: WebgpuStencilFaceState) => ({ compare: word<GPUCompareFunction>(x.compare), failOp: word<GPUStencilOperation>(x.fail_op), depthFailOp: word<GPUStencilOperation>(x.depth_fail_op), passOp: word<GPUStencilOperation>(x.pass_op) })
const constants = (all: { name: string, value: number }[]) => Object.fromEntries(all.map(c => [c.name, c.value]))
const size = (n: bigint | null) => n === null ? undefined : Number(n)
function binding(x: WebgpuBindingType): Partial<GPUBindGroupLayoutEntry> {
  switch (x.is) {
    case 'Uniform': return { buffer: { type: 'uniform', hasDynamicOffset: x.has_dynamic_offset, minBindingSize: Number(x.min_binding_size) } }
    case 'Storage': return { buffer: { type: x.read_only ? 'read-only-storage' : 'storage', hasDynamicOffset: x.has_dynamic_offset, minBindingSize: Number(x.min_binding_size) } }
    case 'Sampler': return { sampler: { type: word(x[0]) } }
    case 'Texture': return { texture: { sampleType: word(x.sample_type), viewDimension: dimension(x.view_dimension), multisampled: x.multisampled } }
    case 'StorageTexture': return { storageTexture: { access: word(x.access), format: format(x.format), viewDimension: dimension(x.view_dimension) } }
  }
}

type Thing = GPUBuffer | GPUTexture | GPUTextureView | GPUSampler | GPUShaderModule | GPUBindGroupLayout | GPUPipelineLayout | GPUBindGroup | GPURenderPipeline | GPUComputePipeline
/** A texture that is always as large as the canvas. */
interface Room { format: GPUTextureFormat, samples: number, texture: GPUTexture | null }

/** What the app shows in one element. */
class Easel {
  readonly owner: bigint
  readonly things = new Map<number, Thing>()
  readonly rooms = new Map<number, Room>()
  commands: WebgpuCommand[] = []
  going = false
  opaque = false
  /** When the first frame of the display came, and how long ago that is. */
  began: number | null = null
  seconds = 0
  canvas: HTMLCanvasElement | null = null
  context: GPUCanvasContext | null = null
  /** As the context was told last. */
  had = ''
  /** It has to be drawn once more. */
  late = true
  /** Something was wrong. It stays as it is until the app says something else. */
  broken = false
  /** What was made is looked at first: a picture with mistakes in it is not shown. */
  waits = 0
  said: string | null = null
  constructor(owner: bigint) { this.owner = owner }

  /** One that is not there is a mistake of the app, and is told as one. */
  get<T extends Thing>(id: WebgpuId, what: string): T {
    const x = this.things.get(id.number)
    if (!x || id.owner !== this.owner) throw new Error(`${what} ${id.number} is not there`)
    return x as T
  }
  forget() {
    for (const x of this.things.values()) if (x instanceof GPUBuffer || x instanceof GPUTexture) x.destroy()
    for (const r of this.rooms.values()) r.texture?.destroy()
    this.things.clear()
    this.rooms.clear()
    this.context?.unconfigure()
  }
}

export class Gpu {
  readonly #page: Page
  readonly #told: () => void
  #device: GPUDevice | null = null
  #state: 'unasked' | 'asked' | 'known' = 'unasked'
  #era = 0n
  /** How many were lost one soon after the other, and what waits for the next. */
  #losses = 0
  #again: ReturnType<typeof setTimeout> | undefined
  /** So that no app can make up the owner of a canvas of another window. */
  readonly #room = crypto.getRandomValues(new BigUint64Array(1))[0]! | 1n
  readonly #easels = new Map<bigint, Easel>()
  #frame = 0
  readonly #sizes: ResizeObserver
  readonly #sight: IntersectionObserver
  readonly #seen = new Set<Element>()

  /** `told` is called when the browser said whether there is one. */
  constructor(page: Page, told: () => void) {
    this.#page = page
    this.#told = told
    this.#sizes = new ResizeObserver(all => { for (const { target } of all) for (const e of this.#easels.values()) if (e.canvas === target) e.late = true; this.#go() })
    this.#sight = new IntersectionObserver(all => { for (const e of all) if (e.isIntersecting) this.#seen.add(e.target); else this.#seen.delete(e.target); this.#go() })
    page.ground.ends.addEventListener('abort', () => { this.#sizes.disconnect(); this.#sight.disconnect(); cancelAnimationFrame(this.#frame); clearTimeout(this.#again); this.#device?.destroy() })
  }

  /** For what the app knows of its surroundings. */
  get known(): boolean { return this.#state === 'known' }
  get asked(): boolean { return this.#state === 'asked' }
  get here(): UiHostGpuHere | null { return this.#device ? { era: this.#era, room: this.#room } : null }
  /** The app wants to know whether there is one. */
  ask() {
    if (this.#state !== 'unasked') return
    this.#state = 'asked'
    void this.#open().catch(e => console.warn(`no GPU: ${e instanceof Error ? e.message : e}`)).finally(() => { this.#state = 'known'; this.#told() })
  }
  async #open() {
    const adapter = await navigator.gpu?.requestAdapter()
    if (!adapter) return
    const device = await adapter.requestDevice()
    if (this.#page.ground.ends.aborted) { device.destroy(); return }
    this.#device = device
    this.#era++
    const since = performance.now()
    void device.lost.then(why => {
      if (why.reason === 'destroyed' || this.#device !== device) return
      // Everything on it is gone. With another one the app makes it again, and until then it shows what it shows without.
      this.#device = null
      for (const e of this.#easels.values()) if (e.canvas) this.#leave(e.canvas)
      this.#easels.clear()
      if (performance.now() - since > LASTED) this.#losses = 0
      this.#told()
      this.#retry(why.message)
    })
  }
  #retry(why: string) {
    const wait = AGAIN[this.#losses++]
    if (wait === undefined) { console.warn(`no GPU any more: it was lost ${AGAIN.length + 1} times. ${why}`); return }
    this.#again = setTimeout(() => {
      const none = (why: string) => { if (!this.#device && !this.#page.ground.ends.aborted) this.#retry(why) }
      this.#open().then(() => { if (this.#device) this.#told(); else none('There is none.') }, e => none(e instanceof Error ? e.message : String(e)))
    }, wait)
  }

  /** What is new on the canvases, before they are in the document. */
  take(frames: WebgpuFrame[]) {
    for (const f of frames) {
      if (!this.#device) return
      let e = this.#easels.get(f.owner)
      if (!e) this.#easels.set(f.owner, e = new Easel(f.owner))
      // The time stands still while nothing goes on.
      if (!e.going) e.began = null
      Object.assign(e, { commands: f.commands, going: f.going, opaque: f.opaque, broken: false, late: true })
      // Before anything of it is made: what is done once would be done by then.
      const why = refusal([...once(f.setup), ...[...this.#easels.values()].map(x => toilOf(x.commands))])
      // In the middle of a frame the app cannot be told.
      if (why) { const it = e; it.commands = []; it.broken = true; queueMicrotask(() => { if (this.#easels.get(it.owner) === it) this.#wrong(it, why) }); continue }
      this.#make(e, f.setup)
    }
  }
  #make(e: Easel, setup: WebgpuOp[]) {
    const device = this.#device!, fresh = setup.some(o => o.is.startsWith('Create'))
    let wrong = ''
    const shaders: Promise<string>[] = []
    device.pushErrorScope('out-of-memory')
    device.pushErrorScope('validation')
    try {
      for (const op of setup) {
        const made = this.#do(device, e, op)
        if (op.is === 'CreateShader' && made) shaders.push((made as GPUShaderModule).getCompilationInfo().then(i => { const m = i.messages.find(m => m.type === 'error'); return m ? `${m.lineNum ? `Line ${m.lineNum}: ` : ''}${m.message}` : '' }))
      }
    } catch (x) { wrong = x instanceof Error ? x.message : String(x) }
    const all = [Promise.all(shaders).then(s => s.find(Boolean) ?? ''), device.popErrorScope().then(x => x?.message ?? ''), device.popErrorScope().then(x => x?.message ?? '')]
    if (fresh) e.waits++
    void Promise.all(all).then(said => {
      if (fresh) e.waits--
      if (this.#easels.get(e.owner) !== e) return
      const why = said.find(Boolean) || wrong
      if (why) this.#wrong(e, why); else if (!e.waits) { this.#right(e); this.#go() }
    }, () => { /* The device is lost, which is heard of elsewhere. */ })
    this.#go()
  }
  #wrong(e: Easel, why: string) {
    e.broken = true
    // What was made before the mistake is not made again: the app begins anew.
    if (e.said !== why) this.#tell(e, why)
  }
  #right(e: Easel) { if (e.said !== null && !e.broken) this.#tell(e, null) }
  #tell(e: Easel, what: string | null) { e.said = what; this.#page.poke({ is: 'Painted', told: [[e.owner, what]], bare: [] }) }

  /** Which element each of them is in now. */
  look(tree: Node, easels: [bigint, bigint][]) {
    const owners = new Map(easels), there = new Set<bigint>(), bare: bigint[] = []
    const walk = (n: Node) => {
      const owner = n.props.easel === undefined ? undefined : owners.get(BigInt(number(n.props.easel))), canvas = this.#page.dom.at.get(n.uid)
      if (owner !== undefined && canvas instanceof HTMLCanvasElement && this.#device) {
        there.add(owner)
        const e = this.#easels.get(owner)
        // Nobody has what it showed: the app draws it from the beginning.
        if (!e) bare.push(owner)
        else if (e.canvas !== canvas) {
          if (e.canvas) this.#leave(e.canvas)
          Object.assign(e, { canvas, context: canvas.getContext('webgpu'), had: '', late: true })
          this.#sizes.observe(canvas)
          this.#sight.observe(canvas)
        }
      }
      n.kids.forEach(walk)
    }
    walk(tree)
    for (const [owner, e] of this.#easels) if (!there.has(owner)) { if (e.canvas) this.#leave(e.canvas); e.forget(); this.#easels.delete(owner) }
    if (bare.length) queueMicrotask(() => this.#page.poke({ is: 'Painted', told: [], bare }))
    this.#go()
  }
  #leave(canvas: Element) { this.#sizes.unobserve(canvas); this.#sight.unobserve(canvas); this.#seen.delete(canvas) }

  // -- Frames ----------------------------------------------------------------------

  #ready(e: Easel): boolean { return (e.going || e.late) && !e.broken && !e.waits && e.context !== null && this.#seen.has(e.canvas!) }
  #go() { if (!this.#frame && this.#device && [...this.#easels.values()].some(e => this.#ready(e))) this.#frame = requestAnimationFrame(now => this.#play(now / 1000)) }
  #play(now: number) {
    this.#frame = 0
    for (const e of this.#easels.values()) {
      if (!this.#device || !this.#ready(e)) continue
      if (e.going) { e.began ??= now - e.seconds; e.seconds = now - e.began }
      this.#draw(this.#device, e)
    }
    this.#go()
  }
  #draw(device: GPUDevice, e: Easel) {
    const canvas = e.canvas!, scale = devicePixelRatio, most = device.limits.maxTextureDimension2D
    const width = Math.min(Math.round(canvas.clientWidth * scale), most), height = Math.min(Math.round(canvas.clientHeight * scale), most)
    if (!width || !height) return
    const had = `${width} ${height} ${e.opaque}`
    if (e.had !== had) {
      if (canvas.width !== width) canvas.width = width
      if (canvas.height !== height) canvas.height = height
      e.context!.configure({ device, format: format('Canvas'), alphaMode: e.opaque ? 'opaque' : 'premultiplied' })
      e.had = had
      for (const [n, r] of e.rooms) this.#furnish(device, e, n, r, width, height)
    }
    e.late = false
    device.pushErrorScope('validation')
    let wrong = ''
    try {
      device.queue.writeBuffer(this.#now(device, e), 0, new Float32Array([width, height, scale, e.seconds]))
      e.things.set(VIEW, e.context!.getCurrentTexture().createView())
      this.#submit(device, e, e.commands)
    } catch (x) { wrong = x instanceof Error ? x.message : String(x) }
    e.things.delete(VIEW)
    void device.popErrorScope().then(x => { const why = x?.message || wrong; if (why && this.#easels.get(e.owner) === e) this.#wrong(e, why) }, () => {})
  }
  #now(device: GPUDevice, e: Easel): GPUBuffer {
    let b = e.things.get(NOW) as GPUBuffer | undefined
    if (!b) e.things.set(NOW, b = device.createBuffer({ label: 'moment', size: 16, usage: UNIFORM | COPY_DST }))
    return b
  }
  #furnish(device: GPUDevice, e: Easel, n: number, r: Room, width: number, height: number) {
    r.texture?.destroy()
    r.texture = device.createTexture({ label: 'attachment', size: { width, height }, sampleCount: r.samples, format: r.format, usage: RENDER_ATTACHMENT })
    e.things.set(n, r.texture.createView())
  }

  // -- The words, one by one -----------------------------------------------------------

  #spot(e: Easel, x: WebgpuTextureSpot): GPUTexelCopyTextureInfo { return { texture: e.get(x.texture.id, 'The texture'), mipLevel: x.mip_level, origin: { x: x.origin.x, y: x.origin.y, z: x.origin.z }, aspect: word(x.aspect) } }

  /** What it made, if it made something. */
  #do(device: GPUDevice, e: Easel, op: WebgpuOp): Thing | undefined {
    const keep = <T extends Thing>(id: WebgpuId, x: T): T => { if (id.owner !== e.owner) throw new Error('that is of another canvas'); e.things.set(id.number, x); return x }
    switch (op.is) {
      case 'CreateBuffer': return keep(op.id, device.createBuffer({ label: op.desc.label, size: Number(op.desc.size), usage: op.desc.usage }))
      case 'CreateTexture': { const d = op.desc; return keep(op.id, device.createTexture({ label: d.label, size: extent(d.size), mipLevelCount: d.mip_level_count, sampleCount: d.sample_count, dimension: dimension(d.dimension), format: format(d.format), usage: d.usage, viewFormats: d.view_formats.map(format) })) }
      case 'CreateAttachment': {
        const r: Room = { format: format(op.format), samples: op.sample_count, texture: null }, [width, height] = e.had.split(' ').map(Number)
        e.rooms.set(op.id.number, r)
        if (width && height) this.#furnish(device, e, op.id.number, r, width, height)
        return
      }
      case 'CreateView': {
        const d = op.desc
        return keep(op.id, e.get<GPUTexture>(op.texture, 'The texture').createView({
          label: d.label, ...d.format && { format: format(d.format) }, ...d.dimension && { dimension: dimension<GPUTextureViewDimension>(d.dimension) }, aspect: word(d.aspect), baseMipLevel: d.base_mip_level, baseArrayLayer: d.base_array_layer,
          ...d.mip_level_count !== null && { mipLevelCount: d.mip_level_count }, ...d.array_layer_count !== null && { arrayLayerCount: d.array_layer_count },
        }))
      }
      case 'CreateSampler': {
        const d = op.desc
        return keep(op.id, device.createSampler({
          label: d.label, addressModeU: word(d.address_mode_u), addressModeV: word(d.address_mode_v), addressModeW: word(d.address_mode_w), magFilter: word(d.mag_filter), minFilter: word(d.min_filter), mipmapFilter: word(d.mipmap_filter),
          lodMinClamp: d.lod_min_clamp, lodMaxClamp: d.lod_max_clamp, ...d.compare && { compare: word<GPUCompareFunction>(d.compare) }, maxAnisotropy: d.max_anisotropy,
        }))
      }
      case 'CreateShader': return keep(op.id, device.createShaderModule({ label: op.label, code: op.code }))
      case 'CreateBindGroupLayout': return keep(op.id, device.createBindGroupLayout({ label: op.desc.label, entries: op.desc.entries.map(x => ({ binding: x.binding, visibility: x.visibility, ...binding(x.ty) })) }))
      case 'LayoutOf': return keep(op.id, e.get<GPURenderPipeline>(op.pipeline, 'The pipeline').getBindGroupLayout(op.group))
      case 'CreatePipelineLayout': return keep(op.id, device.createPipelineLayout({ label: op.desc.label, bindGroupLayouts: op.desc.bind_group_layouts.map(l => e.get<GPUBindGroupLayout>(l.id, 'The layout')) }))
      case 'CreateBindGroup': return keep(op.id, device.createBindGroup({
        label: op.desc.label, layout: e.get(op.desc.layout.id, 'The layout'), entries: op.desc.entries.map(({ binding, resource: r }) => ({
          binding, resource: r.is === 'Buffer' ? { buffer: r[0].id.number === NOW ? this.#now(device, e) : e.get<GPUBuffer>(r[0].id, 'The buffer') } : r.is === 'BufferPart' ? { buffer: e.get<GPUBuffer>(r.buffer.id, 'The buffer'), offset: Number(r.offset), size: Number(r.size) }
            : r.is === 'Sampler' ? e.get<GPUSampler>(r[0].id, 'The sampler') : e.get<GPUTextureView>(r[0].id, 'The view'),
        })),
      }))
      case 'CreateRenderPipeline': {
        const d = op.desc, z = d.depth_stencil, f = d.fragment, p = d.primitive
        return keep(op.id, device.createRenderPipeline({
          label: d.label, layout: d.layout ? e.get<GPUPipelineLayout>(d.layout.id, 'The layout') : 'auto',
          vertex: { module: e.get(d.vertex.module.id, 'The shader'), ...d.vertex.entry_point && { entryPoint: d.vertex.entry_point }, constants: constants(d.vertex.constants), buffers: d.vertex.buffers.map(b => ({ arrayStride: Number(b.array_stride), stepMode: word<GPUVertexStepMode>(b.step_mode), attributes: b.attributes.map(a => ({ format: vertex(a.format), offset: Number(a.offset), shaderLocation: a.shader_location })) })) },
          primitive: { topology: word(p.topology), ...p.strip_index_format && { stripIndexFormat: word<GPUIndexFormat>(p.strip_index_format) }, frontFace: word(p.front_face), cullMode: p.cull_mode ? word(p.cull_mode) : 'none' },
          ...z && { depthStencil: { format: format(z.format), depthWriteEnabled: z.depth_write_enabled, depthCompare: word<GPUCompareFunction>(z.depth_compare), stencilFront: stencil(z.stencil_front), stencilBack: stencil(z.stencil_back), stencilReadMask: z.stencil_read_mask, stencilWriteMask: z.stencil_write_mask, depthBias: z.depth_bias, depthBiasSlopeScale: z.depth_bias_slope_scale, depthBiasClamp: z.depth_bias_clamp } },
          multisample: { count: d.multisample.count, mask: Number(d.multisample.mask) >>> 0, alphaToCoverageEnabled: d.multisample.alpha_to_coverage_enabled },
          ...f && { fragment: { module: e.get<GPUShaderModule>(f.module.id, 'The shader'), ...f.entry_point && { entryPoint: f.entry_point }, constants: constants(f.constants), targets: f.targets.map(t => ({ format: format(t.format), ...t.blend && { blend: { color: blend(t.blend.color), alpha: blend(t.blend.alpha) } }, writeMask: t.write_mask })) } },
        }))
      }
      case 'CreateComputePipeline': { const d = op.desc; return keep(op.id, device.createComputePipeline({ label: d.label, layout: d.layout ? e.get<GPUPipelineLayout>(d.layout.id, 'The layout') : 'auto', compute: { module: e.get(d.module.id, 'The shader'), ...d.entry_point && { entryPoint: d.entry_point }, constants: constants(d.constants) } })) }
      case 'WriteBuffer': device.queue.writeBuffer(e.get(op.buffer, 'The buffer'), Number(op.offset), op.data as Uint8Array<ArrayBuffer>); return
      case 'WriteTexture': device.queue.writeTexture(this.#spot(e, op.to), op.data as Uint8Array<ArrayBuffer>, rows(op.rows), extent(op.size)); return
      case 'Submit': this.#submit(device, e, op[0]); return
      case 'Map': void e.get<GPUBuffer>(op.buffer, 'The buffer').mapAsync(op.mode === 'Read' ? 1 : 2, Number(op.offset), size(op.size)).catch(() => {}); return
      case 'WriteMapped': { const b = e.get<GPUBuffer>(op.buffer, 'The buffer'); if (b.mapState !== 'mapped') throw new Error('The buffer is not mapped'); new Uint8Array(b.getMappedRange(Number(op.offset), op.data.length)).set(op.data); return }
      case 'Unmap': e.get<GPUBuffer>(op[0], 'The buffer').unmap(); return
      case 'Drop': case 'Destroy': {
        const x = e.things.get(op[0].number), r = e.rooms.get(op[0].number)
        // What nobody names any more may still be drawn with: the browser waits for that by itself, unless it is told to destroy it.
        if (op.is === 'Destroy' && (x instanceof GPUBuffer || x instanceof GPUTexture)) x.destroy()
        r?.texture?.destroy()
        e.things.delete(op[0].number)
        e.rooms.delete(op[0].number)
        return
      }
      case 'Forget': e.forget(); e.had = ''; return
    }
  }

  #submit(device: GPUDevice, e: Easel, commands: WebgpuCommand[]) {
    const encoder = device.createCommandEncoder(), buffer = (id: WebgpuId) => e.get<GPUBuffer>(id, 'The buffer')
    let draws: GPURenderPassEncoder | null = null, works: GPUComputePassEncoder | null = null
    const drawing = () => { if (!draws) throw new Error('That goes in a render pass'); return draws }, working = () => { if (!works) throw new Error('That goes in a compute pass'); return works }
    for (const c of commands) switch (c.is) {
      case 'BeginRenderPass': {
        const { label, color_attachments, depth_stencil_attachment: z } = c[0], view = (v: { id: WebgpuId }) => e.get<GPUTextureView>(v.id, 'The view')
        draws = encoder.beginRenderPass({
          label, colorAttachments: color_attachments.map(a => ({ view: view(a.view), ...a.resolve_target && { resolveTarget: view(a.resolve_target) }, loadOp: a.load.is === 'Clear' ? 'clear' : 'load', ...a.load.is === 'Clear' && { clearValue: a.load[0] }, storeOp: word<GPUStoreOp>(a.store) })),
          ...z && { depthStencilAttachment: {
            view: view(z.view), depthLoadOp: z.depth_clear === null ? 'load' : 'clear', ...z.depth_clear !== null && { depthClearValue: z.depth_clear }, depthStoreOp: word<GPUStoreOp>(z.depth_store),
            ...z.has_stencil && { stencilLoadOp: z.stencil_clear === null ? 'load' : 'clear', ...z.stencil_clear !== null && { stencilClearValue: z.stencil_clear }, stencilStoreOp: word<GPUStoreOp>(z.stencil_store) },
          } },
        })
        break
      }
      case 'BeginComputePass': works = encoder.beginComputePass({ label: c[0] }); break
      case 'EndPass': draws?.end(); works?.end(); draws = works = null; break
      case 'SetRenderPipeline': drawing().setPipeline(e.get(c[0], 'The pipeline')); break
      case 'SetComputePipeline': working().setPipeline(e.get(c[0], 'The pipeline')); break
      case 'SetBindGroup': (works ?? drawing()).setBindGroup(c.index, e.get<GPUBindGroup>(c.group, 'The group'), c.offsets); break
      case 'SetVertexBuffer': drawing().setVertexBuffer(c.slot, buffer(c.buffer), Number(c.offset), size(c.size)); break
      case 'SetIndexBuffer': drawing().setIndexBuffer(buffer(c.buffer), word(c.format), Number(c.offset), size(c.size)); break
      case 'SetViewport': drawing().setViewport(c.x, c.y, c.width, c.height, c.min_depth, c.max_depth); break
      case 'SetScissorRect': drawing().setScissorRect(c.x, c.y, c.width, c.height); break
      case 'SetBlendConstant': drawing().setBlendConstant(c[0]); break
      case 'SetStencilReference': drawing().setStencilReference(c[0]); break
      case 'Draw': drawing().draw(c.vertex_count, c.instance_count, c.first_vertex, c.first_instance); break
      case 'DrawIndexed': drawing().drawIndexed(c.index_count, c.instance_count, c.first_index, c.base_vertex, c.first_instance); break
      case 'DrawIndirect': drawing().drawIndirect(buffer(c.buffer), Number(c.offset)); break
      case 'DrawIndexedIndirect': drawing().drawIndexedIndirect(buffer(c.buffer), Number(c.offset)); break
      case 'Dispatch': working().dispatchWorkgroups(c.x, c.y, c.z); break
      case 'DispatchIndirect': working().dispatchWorkgroupsIndirect(buffer(c.buffer), Number(c.offset)); break
      case 'CopyBufferToBuffer': encoder.copyBufferToBuffer(buffer(c.from), Number(c.from_offset), buffer(c.to), Number(c.to_offset), Number(c.size)); break
      case 'CopyBufferToTexture': encoder.copyBufferToTexture({ buffer: buffer(c.from), ...rows(c.rows) }, this.#spot(e, c.to), extent(c.size)); break
      case 'CopyTextureToBuffer': encoder.copyTextureToBuffer(this.#spot(e, c.from), { buffer: buffer(c.to), ...rows(c.rows) }, extent(c.size)); break
      case 'CopyTextureToTexture': encoder.copyTextureToTexture(this.#spot(e, c.from), this.#spot(e, c.to), extent(c.size)); break
      case 'ClearBuffer': encoder.clearBuffer(buffer(c.buffer), Number(c.offset), size(c.size)); break
      case 'PushDebugGroup': (draws ?? works ?? encoder).pushDebugGroup(c[0]); break
      case 'PopDebugGroup': (draws ?? works ?? encoder).popDebugGroup(); break
    }
    device.queue.submit([encoder.finish()])
  }
}
