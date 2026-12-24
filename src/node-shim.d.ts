// 워커가 쓰는 Node 기능만 적은 형식. @types/node 를 설치하지 않으려고 둔다.
declare module 'node:child_process' {
  export function execFile(
    file: string,
    args: readonly string[],
    options: { windowsHide?: boolean; maxBuffer?: number; timeout?: number; env?: Record<string, string | undefined> },
    callback: (error: Error | null, stdout: string, stderr: string) => void
  ): unknown
}
declare module 'node:fs' {
  export function statSync(path: string, options: { throwIfNoEntry: false }): { isFile(): boolean } | undefined
  export function existsSync(path: string): boolean
  export function mkdtempSync(prefix: string): string
  export function readFileSync(path: string, encoding: 'utf8'): string
  export function rmSync(path: string, options: { recursive: boolean; force: boolean }): void
}
declare module 'node:os' {
  export function tmpdir(): string
}
declare module 'node:fs/promises' {
  export function mkdir(path: string, options?: { recursive: boolean }): Promise<unknown>
  export function writeFile(path: string, text: string, options?: 'utf8' | { encoding: 'utf8'; flag: 'wx' }): Promise<void>
  export function symlink(target: string, path: string, type: 'junction' | 'file'): Promise<void>
  export function lstat(path: string): Promise<{ isSymbolicLink(): boolean }>
  export function readdir(path: string): Promise<string[]>
  export function readFile(path: string, encoding: 'utf8'): Promise<string>
  export function stat(path: string): Promise<{ mtimeMs: number; size: number }>
  export function open(path: string, flags: 'r'): Promise<{
    stat(): Promise<{ size: number }>
    read(buffer: Buffer, offset: number, length: number, position: number): Promise<{ bytesRead: number }>
    close(): Promise<void>
  }>
}
interface Buffer { length: number; toString(encoding: 'utf8', start: number, end: number): string }
declare const Buffer: { alloc(size: number): Buffer }
declare module 'node:path' {
  export function join(...parts: string[]): string
  export function dirname(path: string): string
  export function resolve(path: string): string
  export const sep: string
}
declare const process: { env: Record<string, string | undefined>; execPath: string; platform: string }
