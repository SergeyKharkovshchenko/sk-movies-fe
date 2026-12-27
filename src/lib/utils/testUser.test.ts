import { describe, expect, it } from 'vitest';
import {
	averageDifference,
	draftsProblem,
	isValidRating,
	ratingsByMovie,
	submittedReviews,
	topUserRows,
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

describe('averageDifference', () => {
	const user: TopUser = {
		userId: 'u1',
		ratings: [
			{ movieId: 'a', rating: 10 },
			{ movieId: 'b', rating: 4 },
			{ movieId: 'z', rating: 1 }
		]
	};

	it('averages the absolute differences over the movies both rated', () => {
		expect(averageDifference({ a: 8, b: 7 }, user)).toBe(2.5); // (2 + 3) / 2
	});

	it('is null without shared movies', () => {
		expect(averageDifference({ c: 5 }, user)).toBeNull();
	});
});

describe('topUserRows', () => {
	it('puts each user rating under its movie, empty where not rated', () => {
		const users: TopUser[] = [{ userId: 'u1', ratings: [{ movieId: 'a', rating: 9 }] }];
		const rows = topUserRows(
			users,
			movies,
			ratingsByMovie([{ movieId: 'a', rating: 7, summary: '', text: '' }])
		);
		expect(rows).toEqual([
			{ userId: 'u1', rated: 1, avgDiff: 2, ratings: { a: 9, b: null, c: null } }
		]);
	});
});
