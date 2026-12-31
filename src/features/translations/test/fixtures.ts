import type { TranslationQueue, TranslatorStatus } from '../services/types'

export function translationQueue(overrides: Partial<TranslationQueue> = {}): TranslationQueue {
  return { queued: [], translating: [], failed: [], completed: [], completedTotal: 0, completedLastWeek: 0, ...overrides }
}

export function translatorStatus(overrides: Partial<TranslatorStatus> = {}): TranslatorStatus {
  return { state: 'online', model: 'legendas-ptbr', hasModel: true, reason: null, ...overrides }
}
