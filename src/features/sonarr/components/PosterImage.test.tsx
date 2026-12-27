import { screen, render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { loadImage } from '../../../test/loadImage';
import { PosterImage } from './PosterImage';

describe('PosterImage', () => {
	it('shows a 16:9 poster whole', () => {
		render(<PosterImage src='/api/sonarr/series/1/poster' title='The Wire' className='w-32' />);
		const poster = screen.getByRole('img', { name: 'Pôster de The Wire' });
		loadImage(poster, 460, 259);

		expect(poster).toHaveClass('object-contain');
	});
});
