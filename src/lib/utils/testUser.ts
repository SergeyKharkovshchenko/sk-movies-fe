export type TopMovie = {
	movieId: string;
	movieTitle: string;
	reviews: number;
	averageRating: number;
};

export type Draft = { rating: number | null; summary: string; text: string };

export type TopUser = {
	userId: string;
	ratings: { movieId: string; rating: number; summary?: string }[];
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

/** Each user's rating per movie: userId -> movieId -> rating. */
export function ratingsByUser(users: TopUser[]): Record<string, Record<string, number>> {
	return Object.fromEntries(
		users.map((user) => [
			user.userId,
			Object.fromEntries(user.ratings.map((r) => [r.movieId, r.rating]))
		])
	);
}

/** What each user wrote about each movie: userId -> movieId -> review summary (blank summaries left out). */
export function summariesByUser(users: TopUser[]): Record<string, Record<string, string>> {
	return Object.fromEntries(
		users.map((user) => [
			user.userId,
			Object.fromEntries(
				user.ratings.filter((r) => r.summary?.trim()).map((r) => [r.movieId, r.summary as string])
			)
		])
	);
}

/** The users whose summary column is still on, in the original order. */
export function visibleSummaryUsers(users: TopUser[], hidden: ReadonlySet<string>): TopUser[] {
	return users.filter((user) => !hidden.has(user.userId));
}
