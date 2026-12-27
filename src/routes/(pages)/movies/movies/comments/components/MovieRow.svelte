<script lang="ts">
	import Divider from '$lib/components/Divider.svelte';
	import { addedMovies, moviesStore, selectedMovie } from '$store/movies';
	// import type { Property } from '$lib/interfaces';

	type Property = any;

	let { movie, minimizeTable } = $props();

	// A movie added by hand (kept in this browser only) can be taken off the list again.
	function removeAdded(event: Event) {
		event.stopPropagation();
		if ($selectedMovie.movieId === movie.movieId) selectedMovie.reset();
		addedMovies.remove(movie.movieId);
	}

	// Opens the panel at once; the reviews load behind it, so a slow or failing request cannot keep it shut.
	function handleProductRowClick(movie: Property) {
		selectedMovie.set(movie);
		moviesStore.getCommentsByMovieId(movie.movieId).catch(() => {});
	}
</script>

<button
	data-cy="products-articles-list"
	class="group hover:bg-primary-100 min-h-10 py-1 grid {minimizeTable
		? 'grid-cols-[100px_200px]'
		: 'grid-cols-[60px_1.5fr_0.8fr_1.3fr_0.6fr_0.7fr_1.1fr_2.2fr]'}
             justify-items-start items-center text-primary-900 text-sm cursor-pointer w-full"
	class:bg-primary-100={$selectedMovie.movieId === movie.movieId ? 'bg-primary-100' : ''}
	onclick={() => handleProductRowClick(movie)}
>
	<input
		type="checkbox"
		class="ml-7 mr-2 w-5 h-5 accent-primary-500 cursor-pointer"
		checked={$selectedMovie.movieId === movie.movieId}
	/>
	<div class="flex items-center gap-2">
		{movie.movieTitle}
		{#if movie.added}
			<span
				role="button"
				tabindex="0"
				class="text-zinc-400 hover:text-red-500"
				title="Remove from the list"
				aria-label="Remove {movie.movieTitle} from the list"
				onclick={removeAdded}
				onkeydown={(e) => (e.key === 'Enter' || e.key === ' ') && removeAdded(e)}>✕</span
			>
		{/if}
	</div>
	{#if !minimizeTable}
		<div class="">{movie.movieId}</div>
		<div class="">{[movie.genre0, movie.genre1, movie.genre2].filter(Boolean).join(', ')}</div>
		<div class="">
			{movie.averageRating == null ? '' : Number(movie.averageRating).toFixed(1)}
		</div>
		<div class="">{movie.duration ?? ''}</div>
		<div class="pr-2 text-left">{(movie.directors ?? []).join(', ')}</div>
		<div class="pr-2 text-left">{(movie.actors ?? []).join(', ')}</div>
	{/if}
</button>
<Divider class="col-span-8" />
