import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
	getTestUser: vi.fn(),
	getTestUserMovies: vi.fn(),
	createTestUser: vi.fn(),
	deleteTestUser: vi.fn(),
	getTestUserTopUsers: vi.fn()
}));
vi.mock('$services/apiService', () => ({ TestUserAPIService: api }));

import TestUser from './TestUser.svelte';

const movies = [
	{ movieId: 'a', movieTitle: 'Alpha', reviews: 9, averageRating: 8.04 },
	{ movieId: 'b', movieTitle: 'Beta', reviews: 7, averageRating: 7 }
];

beforeEach(() => {
	vi.clearAllMocks();
	api.getTestUserMovies.mockResolvedValue(movies);
	api.getTestUser.mockResolvedValue({ exists: false, userId: 'test_user', reviews: [] });
	api.getTestUserTopUsers.mockResolvedValue([
		{ userId: 'ur1', ratings: [{ movieId: 'a', rating: 3, summary: 'Overrated epic' }] },
		{ userId: 'ur2', ratings: [{ movieId: 'b', rating: 5, summary: 'Quiet and sad' }] }
	]);
	api.createTestUser.mockResolvedValue({ reviews: 1 });
});

async function loaded() {
	render(TestUser);
	await screen.findByText('Alpha');
}

describe('test_user page', () => {
	it('shows one table with the movies and the rating inputs', async () => {
		await loaded();
		expect(screen.getAllByRole('table')).toHaveLength(1);
		expect(screen.getByLabelText('Your rating of Alpha')).toBeTruthy();
		expect(screen.queryByText('Your review')).toBeNull();
		expect(screen.queryByText('ur1')).toBeNull();
		expect(api.getTestUserTopUsers).not.toHaveBeenCalled();
	});

	it('switches the review fields on and off', async () => {
		await loaded();
		const toggle = screen.getByRole('switch', { name: /review fields/i });
		await fireEvent.click(toggle);
		expect(screen.getByText('Your review')).toBeTruthy();
		expect(screen.getByLabelText('Review summary of Alpha')).toBeTruthy();
		await fireEvent.click(toggle);
		expect(screen.queryByText('Your review')).toBeNull();
	});

	it('shows the other users ratings without rating anything first, loading them once', async () => {
		await loaded();
		const toggle = screen.getByRole('switch', { name: /other users' ratings/i });
		await fireEvent.click(toggle);

		expect(await screen.findByText('ur1')).toBeTruthy();
		expect(screen.getByText('ur2')).toBeTruthy();
		expect(screen.getByText('3')).toBeTruthy(); // ur1 on Alpha
		expect(screen.getByText('5')).toBeTruthy(); // ur2 on Beta
		expect(api.getTestUserTopUsers).toHaveBeenCalledTimes(1);
		expect(api.getTestUserTopUsers).toHaveBeenCalledWith(['a', 'b'], 10);

		await fireEvent.click(toggle); // off
		expect(screen.queryByText('ur1')).toBeNull();
		await fireEvent.click(toggle); // on again: no second request
		expect(await screen.findByText('ur1')).toBeTruthy();
		expect(api.getTestUserTopUsers).toHaveBeenCalledTimes(1);
	});

	it('shows the review summaries of the other users and switches their columns off one by one', async () => {
		await loaded();
		await fireEvent.click(screen.getByRole('switch', { name: /review summaries/i }));

		expect(await screen.findByText('Overrated epic')).toBeTruthy();
		expect(screen.getByText('Quiet and sad')).toBeTruthy();
		expect(api.getTestUserTopUsers).toHaveBeenCalledTimes(1);

		const chips = screen.getByRole('group', { name: /summary columns/i });
		const ur1 = Array.from(chips.querySelectorAll('button')).find((b) => b.textContent === 'ur1')!;
		await fireEvent.click(ur1);
		expect(screen.queryByText('Overrated epic')).toBeNull();
		expect(screen.getByText('Quiet and sad')).toBeTruthy();
		expect(ur1.getAttribute('aria-pressed')).toBe('false');

		await fireEvent.click(ur1); // back on
		expect(await screen.findByText('Overrated epic')).toBeTruthy();
	});

	it('has no "Avg diff" column any more', async () => {
		await loaded();
		await fireEvent.click(screen.getByRole('switch', { name: /other users' ratings/i }));
		await screen.findByText('ur1');
		expect(screen.queryByText(/avg diff/i)).toBeNull();
	});

	it('keeps the add button disabled until a movie is rated, then adds the reviews', async () => {
		await loaded();
		const add = screen.getByRole('button', { name: /add test_user/i });
		expect(add.getAttribute('aria-disabled')).toBe('true');
		await fireEvent.click(add);
		expect(api.createTestUser).not.toHaveBeenCalled();

		await fireEvent.input(screen.getByLabelText('Your rating of Alpha'), {
			target: { value: '8' }
		});
		await waitFor(() => expect(add.getAttribute('aria-disabled')).toBe('false'));
		await fireEvent.click(add);

		await waitFor(() => expect(api.createTestUser).toHaveBeenCalledTimes(1));
		expect(api.createTestUser).toHaveBeenCalledWith([
			{ movieId: 'a', rating: 8, summary: '', text: '' }
		]);
	});

	it('reports a failed load of the other users and switches the toggle off', async () => {
		api.getTestUserTopUsers.mockResolvedValue({ error: 'boom' });
		await loaded();
		await fireEvent.click(screen.getByRole('switch', { name: /other users' ratings/i }));
		expect((await screen.findByRole('alert')).textContent).toContain('boom');
		expect(
			screen.getByRole('switch', { name: /other users' ratings/i }).getAttribute('aria-checked')
		).toBe('false');
	});
});
