/** @example seriesName({ seriesId: 7, seriesTitle: null }) // 'Série 7' */
export function seriesName({ seriesId, seriesTitle }: { seriesId: number; seriesTitle: string | null }): string {
	return seriesTitle ?? `Série ${seriesId}`;
}
