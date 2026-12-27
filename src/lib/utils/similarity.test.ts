import { describe, expect, it } from 'vitest';
import {
	comparisonRows,
	formatPercent,
	overlapSummary,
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
