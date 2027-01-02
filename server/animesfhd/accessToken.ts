/**
 * The only place that knows how the access token goes to AnimesFHD (ANIMESFHD_ACCESS_TOKEN, empty by default).
 *
 * PROVISIONAL: AnimesFHD has not given a token nor said how to send it. `Authorization: Bearer` is a guess at the
 * usual way; when they answer, change this function (and its test in videoDownload.test.ts) to what they ask.
 * The header goes only to the host of the video link, never to the host it redirects to (see `openUrl`); if they want
 * it there, or in the query string, mind that the address of a request is recorded in the traces.
 * @example accessHeaders(null) // {}
 */
export function accessHeaders(accessToken: string | null): Record<string, string> {
  return accessToken ? { Authorization: `Bearer ${accessToken}` } : {}
}
