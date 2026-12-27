import { fireEvent } from '@testing-library/react';

/**
 * jsdom never decodes images: gives the element its natural size, then fires `load`.
 * @example loadImage(screen.getByRole('img'), 460, 259)
 */
export function loadImage(image: HTMLElement, naturalWidth: number, naturalHeight: number): void {
	Object.defineProperty(image, 'naturalWidth', { configurable: true, value: naturalWidth });
	Object.defineProperty(image, 'naturalHeight', { configurable: true, value: naturalHeight });
	fireEvent.load(image);
}
