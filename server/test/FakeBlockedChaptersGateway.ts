import { MangasGatewayError, type BlockedChapter, type BlockedChaptersGateway } from '../mangas/blockedChaptersGateway.js'

/**
 * In-memory gateway for route tests; `failWith` makes every call reject like the real one does.
 * @example new FakeBlockedChaptersGateway({ blocked: [chapter] })
 */
export class FakeBlockedChaptersGateway implements BlockedChaptersGateway {
  constructor(private readonly data: { blocked?: BlockedChapter[]; failWith?: string } = {}) {}

  async listBlocked(): Promise<BlockedChapter[]> {
    if (this.data.failWith) throw new MangasGatewayError(this.data.failWith)
    return this.data.blocked ?? []
  }
}
