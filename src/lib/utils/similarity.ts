export type SharedMovie = {
	movieId: string;
	movieTitle: string;
	rating: number;
	otherRating: number;
	/** What each user wrote about the movie (the review summary). */
	summary: string;
	otherSummary: string;
	/** Cosine similarity of the two review vectors for this movie. */
	similarity: number;
};

export type SimilarityExplanation = {
	userId: string;
	otherUserId: string;
	similarity: number;
	dimensions: number;
	sharedMovies: SharedMovie[];
	/** Direct rating comparison on all movies both users reviewed; absent in answers cached by an older backend. */
	sharedMovieCount?: number;
	avgRatingGap?: number;
	ratingMatch?: number;
};

export function formatPercent(similarity: number): string {
	return `${(similarity * 100).toFixed(1)}%`;
}

/** One sentence on how alike the two users' reviews are, naming the closest and the most different movie. */
export function overlapSummary(explanation: SimilarityExplanation): string {
	const movies = [...explanation.sharedMovies].sort((a, b) => b.similarity - a.similarity);
	if (!movies.length) return 'They reviewed no movie in common, so there is nothing to compare.';
	const count = `They both reviewed ${movies.length} ${movies.length === 1 ? 'movie' : 'movies'}`;
	if (movies.length === 1) {
		return `${count}; their reviews are ${formatPercent(movies[0].similarity)} alike.`;
	}
	const closest = movies[0];
	const furthest = movies[movies.length - 1];
	return `${count}. Their reviews agree most on ${closest.movieTitle} (${formatPercent(closest.similarity)}) and least on ${furthest.movieTitle} (${formatPercent(furthest.similarity)}).`;
}

/**
 * One sentence on the direct rating comparison (no embeddings): how far apart the two users' ratings are
 * on the movies both reviewed. Null when the backend sent no such figure.
 */
export function ratingMatchSummary(explanation: SimilarityExplanation): string | null {
	const { ratingMatch, avgRatingGap, sharedMovieCount } = explanation;
	if (ratingMatch === undefined || avgRatingGap === undefined || !sharedMovieCount) return null;
	const movies = sharedMovieCount === 1 ? 'movie' : 'movies';
	return `On the ${sharedMovieCount} ${movies} both reviewed, their ratings differ by ${avgRatingGap.toFixed(1)} points on average, a ${formatPercent(ratingMatch)} rating match.`;
}

export type SimilarUser = {
	userId: string;
	similarity: number;
	rank: number;
	sharedMovieCount?: number;
	avgRatingGap?: number;
	ratingMatch?: number;
};

/** The `count` users with the highest embedding similarity, ranked 1.. in that order. */
export function topByEmbedding(users: SimilarUser[], count: number): SimilarUser[] {
	return [...users]
		.sort((a, b) => b.similarity - a.similarity)
		.slice(0, count)
		.map((user, index) => ({ ...user, rank: index + 1 }));
}

/**
 * The `count` users whose ratings are closest to the target user's, ranked 1.. in that order. Users
 * without a rating comparison (no shared movie) are left out; ties go to the one with more shared movies.
 */
export function topByRatingMatch(users: SimilarUser[], count: number): SimilarUser[] {
	return users
		.filter((user) => user.ratingMatch !== undefined && user.ratingMatch !== null)
		.sort(
			(a, b) =>
				(b.ratingMatch as number) - (a.ratingMatch as number) ||
				(b.sharedMovieCount ?? 0) - (a.sharedMovieCount ?? 0)
		)
		.slice(0, count)
		.map((user, index) => ({ ...user, rank: index + 1 }));
}
