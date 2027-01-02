/**
 * Why the queue of a series stopped and how many episodes were left out.
 * @example describeStop({ reason: 'AnimesFHD respondeu HTTP 500', remaining: 2 })
 */
export function describeStop({ reason, remaining }: { reason: string; remaining: number }): string {
	if (remaining === 0) return `${reason}.`;
	return `${reason}. A fila parou: ${remaining === 1 ? '1 episódio não foi pedido' : `${remaining} episódios não foram pedidos`}.`;
}
