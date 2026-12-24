import { readFile, rename, writeFile } from 'node:fs/promises'
import { emptyHistory, type History } from './history'

type Codec = Pick<Electron.SafeStorage, 'encryptStringAsync' | 'decryptStringAsync'>

export class Store {
  private pending = Promise.resolve()
  private readable = false

  constructor(private readonly file: string, private readonly codec: Codec) {}

  async load(): Promise<History> {
    let data: Buffer
    try {
      data = await readFile(this.file)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
      this.readable = true
      return emptyHistory()
    }
    const decoded = await this.codec.decryptStringAsync(data)
    const state = JSON.parse(decoded.result)
    if (state?.version !== 1 || !Array.isArray(state.entries)
        || !['new', 'paused', 'recording'].includes(state.capture)) {
      throw new Error('无法识别剪贴板历史版本')
    }
    this.readable = true
    return state
  }

  // Serialize writes so a slow encryption cannot restore an older state.
  save(state: History) {
    if (!this.readable) return Promise.reject(new Error('历史文件未读取'))
    const snapshot = JSON.stringify(state)
    const write = this.pending.then(async () => {
      const encrypted = await this.codec.encryptStringAsync(snapshot)
      const temp = this.file + '.tmp'
      await writeFile(temp, encrypted, { mode: 0o600 })
      await rename(temp, this.file)
    })
    this.pending = write.catch(() => {})
    return write
  }

  flush() { return this.pending }
}
