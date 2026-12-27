import { derived, writable, type Writable } from 'svelte/store';
import { moviesAPIService } from '$services/apiService';

export const movies: Writable<any> = writable([]);
export const comments: Writable<any> = writable({});

async function getGenres(): Promise<{ genre: string; movies: number }[]> {
	const result = await moviesAPIService.getGenres();
	return Array.isArray(result) ? result : [];
}

let moviesRequest = 0;

/** Loads movies, optionally only those of one genre (filtered by the backend). */
async function getAllMovies(genre?: string) {
	const request = ++moviesRequest;
	const result = await moviesAPIService.getAllMovies(genre);
	// Ignore an answer that arrives after a newer request was made (fast genre switching).
	if (request === moviesRequest) movies.set(Array.isArray(result) ? result : []);
}

async function getmoviesByActor(actor: any) {
	movies.set(await moviesAPIService.getmoviesByActor(actor));
}

async function getCommentsByMovieId(id: any) {
	const commentsById = await moviesAPIService.getCommentsByMovieId(id);

	// null marks a failed load, so the panel can say so instead of showing "no reviews".
	comments.update((comments) => ({
		...comments,
		[id]: Array.isArray(commentsById) ? commentsById : null
	}));
}

async function addCommentsByMovieId(comment: any, id: any, user: any) {
	const commentsById = await moviesAPIService.addCommentsByMovieId(id, comment, user.userId);
	comments.update((commments) => ({
		...commments,
		id: commentsById
	}));
}

async function getPoster(id: string) {
	return await moviesAPIService.getPoster(id);
}

async function embedPoster(id: string) {
	return await moviesAPIService.embedPoster(id);
}

async function getPosterSimilarity(id: string) {
	return await moviesAPIService.getPosterSimilarity(id);
}

async function getSavedPosters() {
	return await moviesAPIService.getSavedPosters();
}

async function searchMovies(title: string) {
	return await moviesAPIService.searchMovies(title);
}

async function getRecommendedMovies(movieIds: string[]) {
	return await moviesAPIService.getRecommendedMovies(movieIds);
}

export const filters: Writable<{ search: string }> = writable({
	search: ''
});

export const filteredMovies = derived([movies, filters], ([$data, $filters]) => {
	return $data.filter(
		(movie: any) =>
			!$filters.search || movie.movieTitle.toLowerCase().includes($filters.search.toLowerCase())
	);
});

export type ListedMovie = { movieId: string; movieTitle: string; added?: boolean };

const ADDED_MOVIES_KEY = 'addedMovies';

function readAddedMovies(): ListedMovie[] {
	try {
		const stored = JSON.parse(localStorage.getItem(ADDED_MOVIES_KEY) ?? '[]');
		return Array.isArray(stored) ? stored : [];
	} catch {
		// No storage during prerendering, or the stored value is unreadable.
		return [];
	}
}

const _addedMovies = writable<ListedMovie[]>(readAddedMovies());

// Movies the user added to the list by hand, remembered in this browser only.
export const addedMovies = {
	subscribe: _addedMovies.subscribe,
	add: (movie: ListedMovie) =>
		_addedMovies.update((list) => {
			const next = [...list.filter((m) => m.movieId !== movie.movieId), movie];
			localStorage.setItem(ADDED_MOVIES_KEY, JSON.stringify(next));
			return next;
		}),
	remove: (movieId: string) =>
		_addedMovies.update((list) => {
			const next = list.filter((m) => m.movieId !== movieId);
			localStorage.setItem(ADDED_MOVIES_KEY, JSON.stringify(next));
			return next;
		})
};

export const listedMovies = derived([movies, addedMovies], ([$movies, $added]) => [
	...$movies,
	...$added
		.filter((added) => !$movies.some((m: ListedMovie) => m.movieId === added.movieId))
		.map((added) => ({ ...added, added: true }))
]);

export const moviesStore = {
	getAllMovies,
	getGenres,
	getmoviesByActor,
	getCommentsByMovieId,
	addCommentsByMovieId,
	getPoster,
	embedPoster,
	getPosterSimilarity,
	getSavedPosters,
	searchMovies,
	getRecommendedMovies
};

const initialSelectedMovies: any = {
	name: '',
	key: '',
	genre: '',
	active: '',
	required: '',
	readonly: ''
};
const _selectedMovie: Writable<any> = writable(initialSelectedMovies);

export const selectedMovie = {
	subscribe: _selectedMovie.subscribe,
	set: _selectedMovie.set,
	update: _selectedMovie.update,
	reset: () => _selectedMovie.set(initialSelectedMovies)
};
