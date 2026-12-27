import { describe, expect, it } from 'vitest';
import {
	comparisonRows,
	formatPercent,
	overlapSummary,
	ratingMatchSummary,
	topByEmbedding,
	topByRatingMatch,
	type SimilarUser,
	type SimilarityExplanation
} from './similarity';

const movie = (movieId: string, rating: number, genres: string[] = []) => ({
	movieId,
	movieTitle: `Movie ${movieId}`,
	rating,
	genres
});

function explanation(partial: Partial<SimilarityExplanation> = {}): SimilarityExplanation {
	return {
		userId: 'u1',
		otherUserId: 'u2',
		similarity: 0.9163,
		dimensions: 1024,
		movies: [movie('b', 7, ['Drama']), movie('a', 9, ['Drama', 'Crime'])],
		otherMovies: [movie('b', 5, ['Drama']), movie('c', 8, ['Western'])],
		sharedMovies: [{ movieId: 'b', movieTitle: 'Movie b', rating: 7, otherRating: 5 }],
		sharedGenres: [{ genre: 'Drama', count: 2, otherCount: 1 }],
		...partial
	};
}

describe('comparisonRows', () => {
	it('lists every movie once, shared movies first', () => {
		const rows = comparisonRows(explanation());
		expect(rows.map((r) => r.movieId)).toEqual(['b', 'a', 'c']);
		expect(rows[0]).toMatchObject({ both: true, rating: 7, otherRating: 5 });
		expect(rows[1]).toMatchObject({
			both: false,
			rating: 9,
			otherRating: null,
			genres: 'Drama, Crime'
		});
		expect(rows[2]).toMatchObject({ both: false, rating: null, otherRating: 8 });
	});

	it('handles profiles without movies', () => {
		expect(comparisonRows(explanation({ movies: [], otherMovies: [] }))).toEqual([]);
	});
});

describe('formatPercent', () => {
	it('rounds to one decimal', () => {
		expect(formatPercent(0.9163)).toBe('91.6%');
		expect(formatPercent(1)).toBe('100.0%');
	});
});

describe('overlapSummary', () => {
	it('names shared movies and genres', () => {
		expect(overlapSummary(explanation())).toBe(
			'They both reviewed 1 of the same movie and share the genres Drama.'
		);
	});

	it('says so when no movie is shared but genres are', () => {
		const text = overlapSummary(explanation({ sharedMovies: [] }));
		expect(text).toContain('share no movies');
		expect(text).toContain('Drama');
	});

	it('says so when nothing is shared', () => {
		expect(overlapSummary(explanation({ sharedMovies: [], sharedGenres: [] }))).toContain(
			'no movies and no genres'
		);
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
