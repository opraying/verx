// What Node, Bun and Cloudflare have, as far as these files and the entries of a server use it, so that `tsc` can look at them and nothing has to be installed. It is written by hand from
// their documents: what is wrong here only shows when e2e/hosts/hosts/check.py runs. Whoever uses more adds it here.

declare var process: { platform: string, pid: number, argv: string[], env: Record<string, string | undefined>, on(signal: 'SIGINT' | 'SIGTERM', f: () => void): void, exit(code: number): never }
declare var Bun: { serve(o: { port: number, hostname: string, fetch(r: Request, server: { timeout(r: Request, seconds: number): void }): Promise<Response> }): { stop(closeActiveConnections?: boolean): Promise<void> } }

interface Buffer extends Uint8Array<ArrayBuffer> {}
declare var Buffer: { from(text: string): Buffer, compare(a: Uint8Array, b: Uint8Array): number }

declare module 'node:fs' {
  export const constants: Record<'O_RDONLY' | 'O_RDWR' | 'O_CREAT' | 'O_NOFOLLOW' | 'O_NONBLOCK', number>
  export function readFileSync(path: string | URL): Uint8Array<ArrayBuffer>
  export function mkdirSync(path: string, o: { recursive: boolean }): void
  export function readdirSync(path: string): string[]
  export function unlinkSync(path: string): void
  export function openSync(path: string, flags: number, mode?: number): number
  export function readSync(file: number, into: Uint8Array, offset: number, length: number, at: number): number
  export function fstatSync(file: number): { size: number }
  export function closeSync(file: number): void
}
declare module 'node:fs/promises' {
  export interface FileHandle {
    read(into: Uint8Array, offset: number, length: number, at: number): Promise<{ bytesRead: number }>
    stat(): Promise<{ size: number }>
    writeFile(bytes: Uint8Array): Promise<void>
    sync(): Promise<void>
    close(): Promise<void>
  }
  export function open(path: string, flags: 'r' | 'wx', mode?: number): Promise<FileHandle>
  export function rename(from: string, to: string): Promise<void>
  export function unlink(path: string): Promise<void>
}
declare module 'node:crypto' {
  export function createHash(kind: 'sha256'): { update(x: string | Uint8Array): { digest(as: 'hex'): string } }
}
declare module 'node:child_process' {
  export function spawnSync(command: string, args: string[], o: { stdio: ('ignore' | 'pipe' | number)[] }): { status: number | null, error?: Error, stderr: Uint8Array | null }
  export function spawn(command: string, args: string[], o: { stdio: 'ignore', detached: boolean }): { pid?: number, unref(): void }
}
declare module 'node:net' {
  export interface Socket { once(event: 'close', f: () => void): this, destroySoon(): void }
}
declare module 'node:stream' {
  export class Readable { static toWeb(from: Readable): ReadableStream<Uint8Array> }
}
declare module 'node:http' {
  import type { Socket } from 'node:net'
  import type { Readable } from 'node:stream'
  export interface IncomingMessage extends Readable { method?: string, url?: string, headers: { host?: string }, rawHeaders: string[], complete: boolean, socket: Socket }
  export interface ServerResponse {
    once(event: 'close', f: () => void): this
    setHeader(name: string, value: string): this
    writeHead(status: number, headers?: string[]): this
    end(body?: Uint8Array): this
  }
  export interface Server { on(event: 'connection', f: (socket: Socket) => void): this, listen(port: number, host: string): this, close(done: (e?: Error) => void): this }
  export function createServer(f: (q: IncomingMessage, s: ServerResponse) => void): Server
}
declare module 'node:sqlite' {
  type Value = null | number | bigint | string | Uint8Array
  export interface StatementSync {
    columns(): { name: string }[]
    setReadBigInts(on: boolean): void
    setReturnArrays(on: boolean): void
    run(...params: Value[]): { changes: number | bigint }
    /** An array for each row after `setReturnArrays(true)`, else an object. */
    all(...params: Value[]): unknown[]
  }
  export class DatabaseSync { constructor(path: string); exec(sql: string): void; prepare(sql: string): StatementSync; close(): void }
}
declare module 'bun:sqlite' {
  type Value = null | number | bigint | string | Uint8Array
  export interface Statement { columnNames: string[], run(...params: Value[]): { changes: number | bigint }, values(...params: Value[]): unknown[][] }
  export class Database {
    constructor(path: string, o: { create?: boolean, readwrite?: boolean, safeIntegers?: boolean })
    exec(sql: string): void
    query(sql: string): Statement
    close(): void
  }
}
declare module 'cloudflare:workers' {
  export class DurableObject { constructor(ctx: unknown, env: unknown); ctx: unknown; env: unknown }
}
declare module '*.wasm' { const module: WebAssembly.Module; export default module }
