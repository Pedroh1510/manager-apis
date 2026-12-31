import { useState } from 'react';
import { CoverImage } from '../../../components/ui/CoverImage';
import { initialsOf } from '../lib/formatSeries';

interface PosterImageProps {
	/** null goes straight to the initials. */
	src: string | null;
	/** Small copy tried before `src`; null when there is none. */
	thumbnailSrc?: string | null;
	title: string;
	/** Width (and any extra) classes, e.g. `w-full` in a card or `w-32` in the detail. */
	className: string;
}

/**
 * A 2:3 poster, or the title initials when there is none or it fails to load.
 * @example <PosterImage src='https://artworks.thetvdb.com/p.jpg' title='Severance' className='w-24' />
 */
export function PosterImage({ src, thumbnailSrc = null, title, className }: PosterImageProps) {
	const [failures, setFailures] = useState(0);
	const currentSrc = [thumbnailSrc, src].filter(Boolean)[failures];
	const frame = `rounded-md border border-border bg-surface-raised ${className}`;
	if (!currentSrc) {
		return (
			<div className={`${frame} grid aspect-[2/3] place-items-center font-mono text-2xl font-semibold text-text-subtle`} aria-label={`Sem pôster: ${title}`}>
				{initialsOf(title)}
			</div>
		);
	}
	return <CoverImage src={currentSrc} alt={`Pôster de ${title}`} onError={() => setFailures((count) => count + 1)} className={frame} />;
}
