/**
 * Any AnimesFHD failure, with a pt-BR message safe to show (502). It never quotes the signed link, the access token
 * or text sent by the site.
 */
export class AnimesFhdError extends Error {}

/** A link that came from the site points somewhere this server must not go. */
export class UnsafeUrlError extends AnimesFhdError {
  constructor(reason: string) {
    super(`endereço recusado: ${reason}`)
  }
}

/** The site does not want to serve this client. It is a state of the product: nothing works around it. */
export class AnimesFhdRefusedError extends AnimesFhdError {
  constructor(readonly details: string) {
    super(`AnimesFHD recusou o download (${details})`)
  }
}

/** (404) */
export class AnimesFhdEntryNotFoundError extends AnimesFhdError {
  constructor(entryId: string) {
    super(`${entryId} não existe no AnimesFHD`)
  }
}

/**
 * Turns whatever a request or its body raised into an error of this module; an abort asked by the caller stays as it is.
 * @example throw toAnimesFhdError(error, 'cdn.example.com', signal)
 */
export function toAnimesFhdError(error: unknown, host: string, signal: AbortSignal): unknown {
  if (error instanceof AnimesFhdError) return error
  if (signal.aborted) {
    const isTimeout = (signal.reason as Error | undefined)?.name === 'TimeoutError'
    return isTimeout ? new AnimesFhdError(`tempo esgotado em ${host}`) : signal.reason
  }
  const code = (error as NodeJS.ErrnoException | null)?.code
  return new AnimesFhdError(`conexão com ${host} falhou (${code ?? 'sem código'})`, { cause: error })
}
