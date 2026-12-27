import { describe, expect, it } from 'vitest';
import {
	draftsProblem,
	isValidRating,
	ratingsByUser,
	summariesByUser,
	visibleSummaryUsers,
	submittedReviews,
	type Draft,
	type TopMovie,
	type TopUser
} from './testUser';

const movies: TopMovie[] = [
	{ movieId: 'a', movieTitle: 'Alpha', reviews: 9, averageRating: 8 },
	{ movieId: 'b', movieTitle: 'Beta', reviews: 7, averageRating: 7 },
	{ movieId: 'c', movieTitle: 'Gamma', reviews: 5, averageRating: 6 }
];
const empty = (): Draft => ({ rating: null, summary: '', text: '' });

describe('submittedReviews', () => {
	it('keeps only rated movies, trimmed, in list order', () => {
		const drafts = {
			a: empty(),
			b: { rating: 7, summary: '  ok ', text: ' fine\n' },
			c: { rating: 3, summary: '', text: '' }
		};
		expect(submittedReviews(movies, drafts)).toEqual([
			{ movieId: 'b', rating: 7, summary: 'ok', text: 'fine' },
			{ movieId: 'c', rating: 3, summary: '', text: '' }
		]);
	});

	it('ignores movies without a draft', () => {
		expect(submittedReviews(movies, {})).toEqual([]);
	});
});

describe('isValidRating', () => {
	it('accepts whole numbers from 1 to 10 only', () => {
		expect([1, 5, 10].every(isValidRating)).toBe(true);
		for (const bad of [0, 11, 5.5, -1, '7', null, undefined, NaN]) {
			expect(isValidRating(bad)).toBe(false);
		}
	});
});

describe('draftsProblem', () => {
	it('asks for a rating when there is none', () => {
		expect(draftsProblem(movies, { a: empty() })).toBe('Rate at least one movie first.');
	});

	it('names the movie with an invalid rating', () => {
		const drafts = { a: { rating: 11, summary: '', text: '' } };
		expect(draftsProblem(movies, drafts)).toBe(
			'The rating of "Alpha" must be a whole number from 1 to 10.'
		);
	});

	it('is empty when everything is fine', () => {
		expect(draftsProblem(movies, { a: { rating: 9, summary: '', text: '' } })).toBe('');
	});
});

describe('ratingsByUser', () => {
	it('maps each user to their rating per movie', () => {
		const users: TopUser[] = [
			{
				userId: 'u1',
				ratings: [
					{ movieId: 'a', rating: 9 },
					{ movieId: 'b', rating: 4 }
				]
			},
			{ userId: 'u2', ratings: [] }
		];
		expect(ratingsByUser(users)).toEqual({ u1: { a: 9, b: 4 }, u2: {} });
	});

	it('is empty without users', () => {
		expect(ratingsByUser([])).toEqual({});
	});
});

describe('summariesByUser', () => {
	const users: TopUser[] = [
		{
			userId: 'u1',
			ratings: [
				{ movieId: 'a', rating: 9, summary: 'Great' },
				{ movieId: 'b', rating: 4, summary: '  ' },
				{ movieId: 'c', rating: 4 }
			]
		},
		{ userId: 'u2', ratings: [] }
	];

	it('maps each user to what they wrote per movie, leaving blanks out', () => {
		expect(summariesByUser(users)).toEqual({ u1: { a: 'Great' }, u2: {} });
	});

	it('keeps the users whose column is still on, in order', () => {
		expect(visibleSummaryUsers(users, new Set(['u1'])).map((u) => u.userId)).toEqual(['u2']);
		expect(visibleSummaryUsers(users, new Set()).map((u) => u.userId)).toEqual(['u1', 'u2']);
	});
});
