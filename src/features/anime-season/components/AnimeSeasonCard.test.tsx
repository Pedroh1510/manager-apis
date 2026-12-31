import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { loadImage } from '../../../test/loadImage';
import { renderWithProviders } from '../../../test/renderWithProviders';
import type { SonarrSituation, Weekday } from '../services/types';
import { seasonItem } from '../test/fixtures';
import { AnimeSeasonCard } from './AnimeSeasonCard';

interface CardOptions {
	isUpcoming?: boolean;
	isSonarrOn?: boolean;
	situation?: SonarrSituation;
}

const renderCard = (item = seasonItem(), { isUpcoming = false, isSonarrOn = true, situation }: CardOptions = {}) =>
	renderWithProviders(<AnimeSeasonCard item={item} isUpcoming={isUpcoming} isSonarrOn={isSonarrOn} situation={situation} />);

describe('AnimeSeasonCard', () => {
	it('card shows the season fields', () => {
		const { unmount } = renderCard();
		const cover = screen.getByRole('img', { name: 'Sousou no Frieren' });
		expect(cover).toHaveAttribute('loading', 'lazy');
		for (const text of ['Sousou no Frieren', "Frieren: Beyond Journey's End", '8,7', '120 mil', '28 ep.', 'Madhouse', 'Adventure', 'Drama', 'Fantasy', 'Sáb 23:00 JST']) {
			expect(screen.getByText(text)).toBeInTheDocument();
		}
		expect(screen.getByText(/Em exibição/)).toBeInTheDocument();
		unmount();

		const sameTitle = renderCard(seasonItem({ titleEnglish: 'Sousou no Frieren', score: null, episodes: null, status: 'notYetAired' }));
		expect(screen.getAllByText('Sousou no Frieren')).toHaveLength(1);
		expect(screen.getByText('Sem score')).toBeInTheDocument();
		expect(screen.getByText('? ep.')).toBeInTheDocument();
		expect(screen.getByText(/Ainda não exibido/)).toBeInTheDocument();
		sameTitle.unmount();

		const finished = renderCard(seasonItem({ status: 'finished' }));
		expect(screen.getByText(/Finalizado/)).toBeInTheDocument();
		finished.unmount();

		const days: Record<Weekday, string> = { monday: 'Seg', tuesday: 'Ter', wednesday: 'Qua', thursday: 'Qui', friday: 'Sex', saturday: 'Sáb', sunday: 'Dom' };
		for (const [day, label] of Object.entries(days) as [Weekday, string][]) {
			const card = renderCard(seasonItem({ broadcast: { day, time: '01:30' } }));
			expect(screen.getByText(`${label} 01:30 JST`)).toBeInTheDocument();
			card.unmount();
		}
	});

	it('shows a 16:9 cover whole', () => {
		renderCard(seasonItem({ title: 'Taiyou yori mo Mabushii Hoshi 2' }));
		const cover = screen.getByRole('img', { name: 'Taiyou yori mo Mabushii Hoshi 2' });
		loadImage(cover, 460, 259);

		expect(cover).toHaveClass('object-contain');
	});

	it('upcoming card shows the premiere date', () => {
		const dated = renderCard(seasonItem({ startDate: { year: 2027, month: 1, day: 9 } }), { isUpcoming: true });
		expect(screen.getByText('Estreia 09/01/2027')).toBeInTheDocument();
		expect(screen.queryByText('Sáb 23:00 JST')).not.toBeInTheDocument();
		dated.unmount();

		const monthOnly = renderCard(seasonItem({ startDate: { year: 2027, month: 4, day: null } }), { isUpcoming: true });
		expect(screen.getByText('Estreia abr. 2027')).toBeInTheDocument();
		monthOnly.unmount();

		for (const startDate of [null, { year: 2027, month: null, day: null }]) {
			const undated = renderCard(seasonItem({ startDate }), { isUpcoming: true });
			expect(screen.getByText('Sem data')).toBeInTheDocument();
			undated.unmount();
		}
	});

	it('synopsis expands in the card', () => {
		const withText = renderCard();
		const toggle = screen.getByRole('button', { name: 'Sinopse' });
		expect(screen.queryByText('During their decade-long quest to defeat the Demon King...')).not.toBeInTheDocument();
		fireEvent.click(toggle);
		expect(toggle).toHaveAttribute('aria-expanded', 'true');
		expect(screen.getByText('During their decade-long quest to defeat the Demon King...')).toBeInTheDocument();
		withText.unmount();

		renderCard(seasonItem({ synopsis: null }));
		fireEvent.click(screen.getByRole('button', { name: 'Sinopse' }));
		expect(screen.getByText('Sem sinopse')).toBeInTheDocument();
	});

	it('mal link opens in a new tab', () => {
		renderCard();
		const link = screen.getByRole('link', { name: 'MAL' });
		expect(link).toHaveAttribute('href', 'https://myanimelist.net/anime/52991/Sousou_no_Frieren');
		expect(link).toHaveAttribute('target', '_blank');
		expect(link).toHaveAttribute('rel', 'noopener noreferrer');
	});

	it('external link says mal or anilist from the url', () => {
		renderWithProviders(
			<>
				<AnimeSeasonCard item={seasonItem({ id: 1, url: 'https://myanimelist.net/anime/61987' })} isUpcoming={false} isSonarrOn={false} />
				<AnimeSeasonCard item={seasonItem({ id: 2, url: 'https://anilist.co/anime/195516' })} isUpcoming={false} isSonarrOn={false} />
			</>
		);
		expect(screen.getAllByTestId('season-card')).toHaveLength(2);
		const links = screen.getAllByRole('link');
		expect(links.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
			['MAL', 'https://myanimelist.net/anime/61987'],
			['AniList', 'https://anilist.co/anime/195516']
		]);
		for (const link of links) {
			expect(link).toHaveAttribute('target', '_blank');
			expect(link).toHaveAttribute('rel', 'noopener noreferrer');
		}
	});

	it('score without votes shows only the score', () => {
		const { container } = renderCard(seasonItem({ score: 8.5, scoredBy: null }));
		expect(screen.getByText('8,5')).toBeInTheDocument();
		expect(container.textContent).not.toContain('mil');
	});

	it('sonarr link uses the english title and needs sonarr', () => {
		const english = renderCard();
		expect(screen.getByRole('link', { name: 'Adicionar no Sonarr' })).toHaveAttribute('href', "/sonarr/adicionar?q=Frieren%3A%20Beyond%20Journey's%20End");
		english.unmount();

		const romaji = renderCard(seasonItem({ titleEnglish: null }));
		expect(screen.getByRole('link', { name: 'Adicionar no Sonarr' })).toHaveAttribute('href', '/sonarr/adicionar?q=Sousou%20no%20Frieren');
		romaji.unmount();

		renderCard(seasonItem(), { isSonarrOn: false });
		expect(screen.queryByRole('link', { name: 'Adicionar no Sonarr' })).not.toBeInTheDocument();
	});

	it.each<{ situation: SonarrSituation; badge: string; hasAdd: boolean; monitor: string | null }>([
		{ situation: { kind: 'inSonarr', seriesId: 7, seasonNumber: 2 }, badge: 'No Sonarr', hasAdd: false, monitor: null },
		{ situation: { kind: 'probable', seriesId: 7 }, badge: 'No Sonarr?', hasAdd: true, monitor: null },
		{ situation: { kind: 'seasonUnmonitored', seriesId: 7, seasonNumber: 2 }, badge: 'Série no Sonarr · T2 não monitorada', hasAdd: false, monitor: 'Monitorar T2' },
		{ situation: { kind: 'seasonUnlisted', seriesId: 7, seasonNumber: 3 }, badge: 'Série no Sonarr · T3 ainda não listada', hasAdd: false, monitor: null }
	])('$situation.kind shows "$badge" and its actions', ({ situation, badge, hasAdd, monitor }) => {
		renderCard(seasonItem(), { situation });
		expect(screen.getByText(badge)).toBeInTheDocument();
		expect(screen.getByRole('link', { name: 'Abrir série' })).toHaveAttribute('href', '/sonarr/7');
		expect(screen.queryAllByRole('link', { name: 'Adicionar no Sonarr' })).toHaveLength(hasAdd ? 1 : 0);
		expect(screen.queryAllByRole('button', { name: /^Monitorar/ }).map((button) => button.textContent)).toEqual(monitor ? [monitor] : []);
	});

	it('outside Sonarr has no badge nor series link', () => {
		renderCard();
		expect(screen.queryByText(/No Sonarr|Série no Sonarr/)).not.toBeInTheDocument();
		expect(screen.queryByRole('link', { name: 'Abrir série' })).not.toBeInTheDocument();
	});
});
