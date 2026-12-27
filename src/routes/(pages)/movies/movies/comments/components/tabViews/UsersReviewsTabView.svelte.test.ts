import { render, screen, within } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const stores = vi.hoisted(() => ({ getPoster: vi.fn(), embedPoster: vi.fn() }));
vi.mock('$store/movies', async () => {
	const { writable } = await import('svelte/store');
	return {
		comments: writable({}),
		selectedMovie: writable({ movieId: 'tt1', movieTitle: 'Alpha' }),
		moviesStore: { getPoster: stores.getPoster, embedPoster: stores.embedPoster }
	};
});

import { comments } from '$store/movies';
import UsersReviewsTabView from './UsersReviewsTabView.svelte';

const review = (over: Record<string, unknown> = {}) => ({
	id: 'r1',
	userId: 'ur1',
	rating: 9,
	reviewDate: '5 May 2017',
	reviewSummary: 'A short headline',
	reviewText: 'The full review text, much longer than the headline.',
	spoiler: false,
	...over
});

beforeEach(() => {
	stores.getPoster.mockResolvedValue({ imageBase64: 'AAAA' });
	comments.set({
		tt1: [review(), review({ id: 'r2', userId: 'ur2', spoiler: true, reviewText: '' })]
	});
});

describe('users reviews tab', () => {
	it('shows the summary and the full review text of each review', () => {
		render(UsersReviewsTabView);
		const first = screen.getByLabelText('Review by ur1');
		expect(within(first).getByText('A short headline')).toBeTruthy();
		expect(
			within(first).getByText('The full review text, much longer than the headline.')
		).toBeTruthy();
		expect(within(first).getByText('9/10')).toBeTruthy();
		expect(within(first).getByText('5 May 2017')).toBeTruthy();
	});

	it('marks spoilers and tolerates a review without text', () => {
		render(UsersReviewsTabView);
		const second = screen.getByLabelText('Review by ur2');
		expect(within(second).getByText('Spoiler')).toBeTruthy();
		expect(within(second).getByText('A short headline')).toBeTruthy();
	});

	it('shows the poster next to the reviews', async () => {
		render(UsersReviewsTabView);
		expect(await screen.findByAltText('Poster of Alpha')).toBeTruthy();
	});

	it('says so when the movie has no reviews', () => {
		comments.set({ tt1: [] });
		render(UsersReviewsTabView);
		expect(screen.getByText('No reviews for this movie yet.')).toBeTruthy();
	});
});
