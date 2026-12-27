export type ProfileMovie = {
	movieId: string;
	movieTitle: string;
	rating: number | null;
	genres: string[];
};

export type SimilarityExplanation = {
	userId: string;
	otherUserId: string;
	similarity: number;
	dimensions: number;
	movies: ProfileMovie[];
	otherMovies: ProfileMovie[];
	sharedMovies: { movieId: string; movieTitle: string; rating: number; otherRating: number }[];
	sharedGenres: { genre: string; count: number; otherCount: number }[];
};

export type ComparisonRow = {
	movieId: string;
	movieTitle: string;
	genres: string;
	rating: number | null;
	otherRating: number | null;
	both: boolean;
};

/** One row per movie either profile was built from; movies in both profiles come first. */
export function comparisonRows(explanation: SimilarityExplanation): ComparisonRow[] {
	const rows = new Map<string, ComparisonRow>();
	for (const movie of explanation.movies) {
		rows.set(movie.movieId, {
			movieId: movie.movieId,
			movieTitle: movie.movieTitle,
			genres: movie.genres.join(', '),
			rating: movie.rating,
			otherRating: null,
			both: false
		});
	}
	for (const movie of explanation.otherMovies) {
		const existing = rows.get(movie.movieId);
		if (existing) {
			existing.otherRating = movie.rating;
			existing.both = true;
		} else {
			rows.set(movie.movieId, {
				movieId: movie.movieId,
				movieTitle: movie.movieTitle,
				genres: movie.genres.join(', '),
				rating: null,
				otherRating: movie.rating,
				both: false
			});
		}
	}
	return [...rows.values()].sort(
		(a, b) => Number(b.both) - Number(a.both) || a.movieTitle.localeCompare(b.movieTitle)
	);
}

export function formatPercent(similarity: number): string {
	return `${(similarity * 100).toFixed(1)}%`;
}

/** One sentence on what the two users have in common, for the explanation panel. */
export function overlapSummary(explanation: SimilarityExplanation): string {
	const movies = explanation.sharedMovies.length;
	const genres = explanation.sharedGenres.map((g) => g.genre);
	if (!movies && !genres.length) {
		return 'They share no movies and no genres; the match comes from how the movie titles and ratings read to the embedding model.';
	}
	const moviePart = movies
		? `They both reviewed ${movies} of the same ${movies === 1 ? 'movie' : 'movies'}`
		: 'They share no movies, so the match comes from similar kinds of movies, not the same ones';
	const genrePart = genres.length ? ` and share the genres ${genres.join(', ')}.` : '.';
	return moviePart + genrePart;
}
