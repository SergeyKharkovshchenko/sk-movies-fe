export type TopMovie = {
	movieId: string;
	movieTitle: string;
	reviews: number;
	averageRating: number;
};

export type Draft = { rating: number | null; summary: string; text: string };

export type TopUser = { userId: string; ratings: { movieId: string; rating: number }[] };

export type TopUserRow = {
	userId: string;
	rated: number;
	/** Mean absolute difference to the test user's ratings on the movies both rated; null if none. */
	avgDiff: number | null;
	ratings: Record<string, number | null>;
};

export type SubmittedReview = { movieId: string; rating: number; summary: string; text: string };

export function isValidRating(rating: unknown): rating is number {
	return typeof rating === 'number' && Number.isInteger(rating) && rating >= 1 && rating <= 10;
}

/** Drafts that have a rating, in the order of the movie list. A movie without a rating is not reviewed. */
export function submittedReviews(
	movies: TopMovie[],
	drafts: Record<string, Draft>
): SubmittedReview[] {
	return movies.flatMap((movie) => {
		const draft = drafts[movie.movieId];
		if (!draft || draft.rating === null || draft.rating === undefined) return [];
		return [
			{
				movieId: movie.movieId,
				rating: draft.rating,
				summary: draft.summary.trim(),
				text: draft.text.trim()
			}
		];
	});
}

/** An error message for the first problem in the drafts, or '' when they can be submitted. */
export function draftsProblem(movies: TopMovie[], drafts: Record<string, Draft>): string {
	const reviews = submittedReviews(movies, drafts);
	if (!reviews.length) return 'Rate at least one movie first.';
	const bad = reviews.find((r) => !isValidRating(r.rating));
	if (bad) {
		const title = movies.find((m) => m.movieId === bad.movieId)?.movieTitle ?? bad.movieId;
		return `The rating of "${title}" must be a whole number from 1 to 10.`;
	}
	return '';
}

export function ratingsByMovie(reviews: SubmittedReview[]): Record<string, number> {
	return Object.fromEntries(reviews.map((r) => [r.movieId, r.rating]));
}

export function averageDifference(
	testRatings: Record<string, number>,
	user: TopUser
): number | null {
	const diffs = user.ratings
		.filter((r) => testRatings[r.movieId] !== undefined)
		.map((r) => Math.abs(testRatings[r.movieId] - r.rating));
	if (!diffs.length) return null;
	return diffs.reduce((sum, d) => sum + d, 0) / diffs.length;
}

/** Rows for the "top users" table: each user's rating per movie plus how far they are from the test user. */
export function topUserRows(
	users: TopUser[],
	movies: TopMovie[],
	testRatings: Record<string, number>
): TopUserRow[] {
	return users.map((user) => ({
		userId: user.userId,
		rated: user.ratings.length,
		avgDiff: averageDifference(testRatings, user),
		ratings: Object.fromEntries(
			movies.map((m) => [
				m.movieId,
				user.ratings.find((r) => r.movieId === m.movieId)?.rating ?? null
			])
		)
	}));
}
