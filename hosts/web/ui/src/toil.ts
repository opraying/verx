// How much an app may have the GPU do in a frame. The same as in a window of ours, so that an app does not find out only there: guest/ui/purse.blood.
import type { WebgpuCommand, WebgpuOp } from './wire.gen.ts'

const MOST_CORNERS = 16777216, MOST_GROUPS = 1048576

export interface Toil { corners: number, groups: number, /** How much is in a buffer, and a shader may have written it there. */ unknown: boolean }
export function toilOf(commands: WebgpuCommand[]): Toil {
  const t: Toil = { corners: 0, groups: 0, unknown: false }
  for (const c of commands) switch (c.is) {
    case 'Draw': t.corners += c.vertex_count * c.instance_count; break
    case 'DrawIndexed': t.corners += c.index_count * c.instance_count; break
    case 'Dispatch': t.groups += c.x * c.y * c.z; break
    case 'DrawIndirect': case 'DrawIndexedIndirect': case 'DispatchIndirect': t.unknown = true
  }
  return t
}
/** What is done once, when things are made. */
export const once = (setup: WebgpuOp[]): Toil[] => setup.flatMap(o => o.is === 'Submit' ? [toilOf(o[0])] : [])

const count = (x: number) => x < 1e15 ? String(x) : 'more than 1000000000000000'
/** Why all of that together is refused, or null. */
export function refusal(all: Toil[]): string | null {
  const corners = all.reduce((n, t) => n + t.corners, 0), groups = all.reduce((n, t) => n + t.groups, 0)
  if (all.some(t => t.unknown)) return 'A view for the GPU draws or works by numbers that are in a buffer (indirect), and nobody can say how much that is. Give the numbers in the command'
  if (corners > MOST_CORNERS) return `This page draws too much: ${count(corners)} corners in a frame, and ${count(MOST_CORNERS)} are allowed`
  if (groups > MOST_GROUPS) return `This page works too much: ${count(groups)} groups in a frame, and ${count(MOST_GROUPS)} are allowed`
  return null
}
