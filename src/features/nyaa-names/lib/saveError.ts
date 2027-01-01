import { getApiErrorMessage, getApiErrorStatus } from '../../../lib/apiError';

const HTTP_CONFLICT = 409;
/** The anime-rss tells the owner of a repeated name only inside this text. */
const CONFLICT_MESSAGE = /^Name ".*" already exists for (.+) \(tvdbId (\d+)\)$/;

/**
 * Why a name was not saved; a conflict says which series already has it.
 * @example describeSaveError(conflict, 123) // 'Este nome já é da série Foo.'
 */
export function describeSaveError(error: unknown, tvdbId: number): string {
	const message = getApiErrorMessage(error);
	const conflict = getApiErrorStatus(error) === HTTP_CONFLICT ? CONFLICT_MESSAGE.exec(message) : null;
	if (!conflict) return message;
	const [, ownerTitle, ownerTvdbId] = conflict;
	return Number(ownerTvdbId) === tvdbId ? 'Este nome já está salvo nesta série.' : `Este nome já é da série ${ownerTitle}.`;
}
