import { describe, expect, it } from 'vitest';
import {
	formatPercent,
	overlapSummary,
	ratingMatchSummary,
	topByEmbedding,
	topByRatingMatch,
	type SimilarUser,
	type SimilarityExplanation
} from './similarity';

const shared = (movieId: string, similarity: number) => ({
	movieId,
	movieTitle: `Movie ${movieId}`,
	rating: 7,
	otherRating: 5,
	summary: 'Gripping',
	otherSummary: 'Slow',
	similarity
});

function explanation(partial: Partial<SimilarityExplanation> = {}): SimilarityExplanation {
	return {
		userId: 'u1',
		otherUserId: 'u2',
		similarity: 0.9163,
		dimensions: 1024,
		sharedMovies: [shared('a', 0.4), shared('b', 0.9), shared('c', 0.6)],
		...partial
	};
}

describe('formatPercent', () => {
	it('rounds to one decimal', () => {
		expect(formatPercent(0.9163)).toBe('91.6%');
		expect(formatPercent(1)).toBe('100.0%');
	});
});

describe('overlapSummary', () => {
	it('names the movies the reviews agree on most and least', () => {
		expect(overlapSummary(explanation())).toBe(
			'They both reviewed 3 movies. Their reviews agree most on Movie b (90.0%) and least on Movie a (40.0%).'
		);
	});

	it('uses the singular for one movie', () => {
		expect(overlapSummary(explanation({ sharedMovies: [shared('a', 0.5)] }))).toBe(
			'They both reviewed 1 movie; their reviews are 50.0% alike.'
		);
	});

	it('says so when no movie is shared', () => {
		expect(overlapSummary(explanation({ sharedMovies: [] }))).toContain('no movie in common');
	});
});

describe('ratingMatchSummary', () => {
	it('states the average gap and the match', () => {
		expect(
			ratingMatchSummary(
				explanation({ sharedMovieCount: 10, avgRatingGap: 0.3, ratingMatch: 0.9667 })
			)
		).toBe(
			'On the 10 movies both reviewed, their ratings differ by 0.3 points on average, a 96.7% rating match.'
		);
	});

	it('uses the singular for one movie', () => {
		expect(
			ratingMatchSummary(explanation({ sharedMovieCount: 1, avgRatingGap: 0, ratingMatch: 1 }))
		).toContain('On the 1 movie both reviewed');
	});

	it('is null without a figure or without shared movies', () => {
		expect(ratingMatchSummary(explanation())).toBeNull();
		expect(ratingMatchSummary(explanation({ sharedMovieCount: 0 }))).toBeNull();
	});
});

describe('top lists of similar users', () => {
	const user = (
		userId: string,
		similarity: number,
		ratingMatch?: number,
		shared = 10
	): SimilarUser => ({
		userId,
		similarity,
		rank: 0,
		ratingMatch,
		sharedMovieCount: shared
	});
	const users = [
		user('a', 0.835, 0.878),
		user('b', 0.818, 0.622),
		user('c', 0.815, 0.9),
		user('d', 0.812, 0.811),
		user('e', 0.8118, 0.9667)
	];

	it('ranks by embedding similarity', () => {
		const top = topByEmbedding(users, 3);
		expect(top.map((u) => [u.rank, u.userId])).toEqual([
			[1, 'a'],
			[2, 'b'],
			[3, 'c']
		]);
	});

	it('ranks by rating match, so a user low on embeddings can lead', () => {
		const top = topByRatingMatch(users, 3);
		expect(top.map((u) => [u.rank, u.userId])).toEqual([
			[1, 'e'],
			[2, 'c'],
			[3, 'a']
		]);
	});

	it('breaks rating ties by shared movies and skips users without a comparison', () => {
		const top = topByRatingMatch(
			[user('x', 0.8, 0.9, 4), user('y', 0.8, 0.9, 8), user('z', 0.8, undefined, 0)],
			5
		);
		expect(top.map((u) => u.userId)).toEqual(['y', 'x']);
	});

	it('does not change the input order', () => {
		const copy = users.map((u) => u.userId);
		topByRatingMatch(users, 3);
		topByEmbedding(users, 3);
		expect(users.map((u) => u.userId)).toEqual(copy);
	});
});
