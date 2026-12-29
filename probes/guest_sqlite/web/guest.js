// The guest loader both MVP hosts share: instantiate the module with no
// imports, pump frames, dispatch events, and perform the external work the
// guest declares as commands (fetch, save), handing each answer back.
//
// ABI 1 (guest_tasks): guest_event(handle,node,kind,num,text),
//                      guest_deliver(handle,text) — fetched titles only.
// ABI 2 (guest_complex): guest_event gains a second number (context-menu
//                      coordinates) and guest_deliver gains a tag
//                      (1 = fetched title, 2 = saved count).

const encoder = new TextEncoder()
const decoder = new TextDecoder()

export function hexDecode(s) {
  if (!s) return ''
  return decoder.decode(Uint8Array.from(s.match(/../g).map(h => parseInt(h, 16))))
}

export async function loadGuest(bytes) {
  const { module, instance } = await WebAssembly.instantiate(bytes, {})
  const imports = WebAssembly.Module.imports(module)
  if (imports.length) throw new Error(`guest module has ${imports.length} imports; MVP host provides none`)
  const e = instance.exports
  if (typeof e.__wasm_call_ctors === 'function') e.__wasm_call_ctors()
  const abi = e.guest_abi_version()
  if (abi !== 1 && abi !== 2) throw new Error(`unsupported guest ABI ${abi}`)
  const handle = e.guest_open(420, 360)
  if (!handle) throw new Error('guest_open failed')

  const alloc = (n) => {
    const ptr = e.blood_alloc(n, 16) >>> 0
    if (!ptr) throw new Error(`blood_alloc(${n}) failed`)
    return ptr
  }
  const withText = (text, fn) => {
    const bytes = encoder.encode(text)
    const ptr = alloc(Math.max(bytes.length, 1))
    new Uint8Array(e.memory.buffer, ptr, bytes.length).set(bytes)
    try { return fn(ptr, bytes.length) } finally { e.blood_free(ptr, Math.max(bytes.length, 1)) }
  }

  function renderOps() {
    if (!e.guest_render(handle)) throw new Error('guest_render failed')
    let cap = 65536
    for (;;) {
      const ptr = alloc(cap)
      const len = e.guest_read_ops(handle, ptr, cap) >>> 0
      if (len <= cap) {
        const text = decoder.decode(new Uint8Array(e.memory.buffer, ptr, len))
        e.blood_free(ptr, cap)
        return text.split('\n').filter(Boolean)
      }
      e.blood_free(ptr, cap)
      cap = len * 2
    }
  }

  return {
    handle,
    abi,
    renderOps,
    event(node, kind, num = 0, num2 = 0, text = '') {
      return withText(text, (ptr, len) => abi >= 2
        ? !!e.guest_event(handle, node, kind, num, num2, ptr, len)
        : !!e.guest_event(handle, node, kind, num, ptr, len))
    },
    deliver(tag, text) {
      return withText(text, (ptr, len) => abi >= 2
        ? !!e.guest_deliver(handle, tag, ptr, len)
        : !!e.guest_deliver(handle, ptr, len))
    },
    close() { e.guest_close(handle) },
  }
}

// Pump until the guest asks for nothing more. Command lines are the guest's
// outside work: `!fetch <hex url>` and `!save <hex titles, comma joined>`.
// performCmd(cmd) runs one and answers {tag, text} for guest_deliver.
export async function settle(guest, applyLines, performCmd) {
  for (;;) {
    const lines = guest.renderOps()
    const cmds = []
    const ops = []
    for (const line of lines) {
      if (line.startsWith('!fetch\t')) cmds.push({ type: 'fetch', url: hexDecode(line.slice(7)) })
      else if (line.startsWith('!http\t')) {
        const [m, u, b, h] = line.slice(6).split('\t')
        cmds.push({ type: 'http', method: hexDecode(m), url: hexDecode(u), body: hexDecode(b ?? ''), headers: hexDecode(h ?? '') })
      }
      else if (line.startsWith('!saveimg\t')) cmds.push({ type: 'saveimg', hex: line.slice(9) })
      else if (line.startsWith('!save\t')) {
        const joined = line.slice(6)
        cmds.push({ type: 'save', titles: joined ? joined.split(',').map(hexDecode) : [] })
      }
      else ops.push(line)
    }
    applyLines(ops)
    if (!cmds.length) return
    for (const cmd of cmds) {
      const ans = await performCmd(cmd)
      guest.deliver(ans.tag, ans.text)
    }
  }
}
