import { Link } from 'react-router-dom';
import { FOCUS_RING } from '../../../components/ui/focusRing';

/** Links to the series page when Lingarr still knows which series the episode belongs to. */
export function TranslationTitle({ title, seriesId }: { title: string; seriesId: number | null }) {
	if (seriesId === null) return <span title={title} className='min-w-0 truncate text-sm font-medium text-text'>{title}</span>;
	return (
		<Link to={`/sonarr/${seriesId}`} title={title} className={`min-w-0 truncate rounded-sm text-sm font-medium text-text hover:text-accent hover:underline ${FOCUS_RING}`}>
			{title}
		</Link>
	);
}
