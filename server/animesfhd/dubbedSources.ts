/** Where a dubbed episode may come from: FenixFlix, or AnimesFHD in reserve. */
export type DubbedSourceId = 'fenixflix' | 'animesfhd'

export interface DubbedSource {
  id: DubbedSourceId
  /** For the messages. */
  name: string
  /** In DATA_DIR: each source has its own pause and its own count of the day. */
  limitsFile: string
}

export const FENIXFLIX: DubbedSource = { id: 'fenixflix', name: 'FenixFlix', limitsFile: 'limites-fenixflix.json' }
export const ANIMESFHD: DubbedSource = { id: 'animesfhd', name: 'AnimesFHD', limitsFile: 'limites-animesfhd.json' }
