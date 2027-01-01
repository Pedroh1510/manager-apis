import type { ReleaseSummary } from '../services/types';

export type RejectionReason = 'Modo de idioma' | 'qualidade' | 'tamanho' | 'outro';

/**
 * Sonarr sends only the message of a refusal, so this matches its fixed English texts. The language mode is a minimum
 * Custom Format score in the profile, hence the score message.
 */
const REASON_PATTERNS: ReadonlyArray<[RejectionReason, RegExp]> = [
	['Modo de idioma', /below series profile minimum/i],
	['qualidade', /is not wanted in profile/i],
	['tamanho', /smaller than minimum allowed|larger than maximum allowed|is too big|unable to validate size/i]
];
const OTHER_REASON: RejectionReason = 'outro';

/** @example rejectionReasonOf('SDTV is not wanted in profile') // 'qualidade' */
export function rejectionReasonOf(rejection: string): RejectionReason {
	return REASON_PATTERNS.find(([, pattern]) => pattern.test(rejection))?.[0] ?? OTHER_REASON;
}

function reasonsOf(release: ReleaseSummary): ReadonlySet<RejectionReason> {
	return new Set(release.rejections.length > 0 ? release.rejections.map(rejectionReasonOf) : [OTHER_REASON]);
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

function summarizeRejected(rejected: ReleaseSummary[]): string {
	const reasons = rejected.map(reasonsOf);
	const countOf = (reason: RejectionReason) => reasons.filter((set) => set.has(reason)).length;
	const known = REASON_PATTERNS.map(([reason]) => ({ reason, count: countOf(reason) })).sort((a, b) => b.count - a.count);
	const counts = [...known, { reason: OTHER_REASON, count: countOf(OTHER_REASON) }].filter(({ count }) => count > 0);
	return `${plural(rejected.length, 'recusado')}: ${counts.map(({ reason, count }) => `${reason} (${count})`).join(', ')}`;
}

/**
 * What an interactive search found, in one line. A release refused for two reasons counts in both, so the reasons may add
 * up to more than the total.
 * @example summarizeSearch(releases) // '5 recusados: Modo de idioma (4), qualidade (2)'
 */
export function summarizeSearch(releases: ReleaseSummary[]): string {
	if (releases.length === 0) return 'nenhum resultado';
	const rejected = releases.filter((release) => !release.approved);
	const approvedCount = releases.length - rejected.length;
	return [approvedCount > 0 && plural(approvedCount, 'aceito'), rejected.length > 0 && summarizeRejected(rejected)].filter(Boolean).join(' · ');
}
