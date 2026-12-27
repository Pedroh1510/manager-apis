import { useState, type SyntheticEvent } from 'react';

/** Width/height above this is not a portrait cover: filling the 2:3 frame would hide more than 11% of its width. */
const MAX_PORTRAIT_RATIO = 0.75;

const FILL = 'absolute inset-0 h-full w-full';

interface CoverImageProps {
	src: string;
	alt: string;
	/** Classes of the 2:3 frame: width, border, motion. */
	className?: string;
	onError?: () => void;
}

/**
 * A cover in a fixed 2:3 frame. Portrait covers fill it; wide or square ones show whole over a blurred copy of themselves.
 * @example <CoverImage src='https://s4.anilist.co/cover.png' alt='Frieren' className='w-full' />
 */
export function CoverImage({ src, alt, className = '', onError }: CoverImageProps) {
	// Holds the src, not a boolean, so a new src starts as portrait until it is measured.
	const [wideSrc, setWideSrc] = useState<string | null>(null);
	const isWide = wideSrc === src;

	const measure = ({ currentTarget }: SyntheticEvent<HTMLImageElement>) => {
		const { naturalWidth, naturalHeight } = currentTarget;
		setWideSrc(naturalWidth / naturalHeight > MAX_PORTRAIT_RATIO ? src : null);
	};

	return (
		<div className={`relative aspect-[2/3] overflow-hidden ${className}`}>
			{/* Scaled up so the transparent edge of the blur stays outside the frame. */}
			{isWide && <img src={src} alt='' aria-hidden='true' className={`${FILL} scale-150 object-cover blur-xl`} />}
			<img src={src} alt={alt} loading='lazy' onLoad={measure} onError={onError} className={`${FILL} ${isWide ? 'object-contain' : 'object-cover'}`} />
		</div>
	);
}
