import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { loadImage } from '../../test/loadImage';
import { CoverImage } from './CoverImage';

const SRC = 'https://s4.anilist.co/cover.png';
const backdropOf = (container: HTMLElement) => container.querySelector('img[aria-hidden="true"]');

describe('CoverImage', () => {
	it.each([
		['16:9', 460, 259],
		['1.4:1', 460, 329],
		['square', 300, 300],
		['just above the limit', 304, 400]
	])('shows a %s cover whole over its own blurred copy', (_name, width, height) => {
		const { container } = render(<CoverImage src={SRC} alt='Capa' />);
		const cover = screen.getByRole('img', { name: 'Capa' });
		loadImage(cover, width, height);

		expect(cover).toHaveClass('object-contain');
		expect(cover).not.toHaveClass('object-cover');
		expect(backdropOf(container)).toHaveAttribute('src', SRC);
		expect(backdropOf(container)).toHaveClass('object-cover', 'blur-xl');
		expect(screen.getAllByRole('img')).toHaveLength(1);
	});

	it.each([
		['2:3', 400, 600],
		['usual AniList', 230, 325],
		['3:4, the limit itself', 300, 400]
	])('fills the frame with a %s cover', (_name, width, height) => {
		const { container } = render(<CoverImage src={SRC} alt='Capa' />);
		const cover = screen.getByRole('img', { name: 'Capa' });
		loadImage(cover, width, height);

		expect(cover).toHaveClass('object-cover');
		expect(cover).not.toHaveClass('object-contain');
		expect(backdropOf(container)).toBeNull();
	});

	it('keeps the 2:3 frame and lazy loading whatever the cover format', () => {
		const { container } = render(<CoverImage src={SRC} alt='Capa' className='w-20' />);
		const cover = screen.getByRole('img', { name: 'Capa' });
		loadImage(cover, 460, 259);

		expect(container.firstElementChild).toHaveClass('aspect-[2/3]', 'overflow-hidden', 'w-20');
		expect(cover).toHaveAttribute('loading', 'lazy');
	});

	it('forgets the format of the previous src', () => {
		const { container, rerender } = render(<CoverImage src={SRC} alt='Capa' />);
		loadImage(screen.getByRole('img', { name: 'Capa' }), 460, 259);
		rerender(<CoverImage src='https://s4.anilist.co/other.png' alt='Capa' />);

		expect(screen.getByRole('img', { name: 'Capa' })).toHaveClass('object-cover');
		expect(backdropOf(container)).toBeNull();
	});

	it('reports a load failure', () => {
		const onError = vi.fn();
		render(<CoverImage src={SRC} alt='Capa' onError={onError} />);
		fireEvent.error(screen.getByRole('img', { name: 'Capa' }));

		expect(onError).toHaveBeenCalledOnce();
	});
});
