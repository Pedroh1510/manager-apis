import { Link } from 'react-router-dom';
import { FOCUS_RING } from '../../../components/ui/focusRing';
import { seriesName } from '../lib/seriesName';

/** @example <SeriesTitleLink seriesId={7} seriesTitle='The Wire' /> */
export function SeriesTitleLink({ seriesId, seriesTitle }: { seriesId: number; seriesTitle: string | null }) {
	return (
		<Link to={`/sonarr/${seriesId}`} className={`rounded-sm font-medium text-text hover:text-accent hover:underline ${FOCUS_RING}`}>
			{seriesName({ seriesId, seriesTitle })}
		</Link>
	);
}
