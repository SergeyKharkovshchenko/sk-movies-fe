<script lang="ts">
	import Divider from '$lib/components/Divider.svelte';
	import { onMount } from 'svelte';
	import SelectedMovieDetails from './SelectedMovieDetails.svelte';
	import MovieRow from './MovieRow.svelte';
	import AddMovie from './AddMovie.svelte';
	import {
		filters,
		listedMovies,
		moviesStore,
		selectedMovie,
		type ListedMovie
	} from '$store/movies';
	let { genre = 'all' }: { genre?: string } = $props();
	// The table is only narrowed while a movie is selected; otherwise it uses the full width.
	let minimizeTable = $derived(Boolean($selectedMovie.movieId));
	let visibleMovies = $derived(
		$listedMovies.filter((movie: ListedMovie) =>
			movie.movieTitle.toLowerCase().includes($filters.search.toLowerCase())
		)
	);

	$effect(() => {
		moviesStore.getAllMovies(genre);
	});

	// Start with the table maximized, even if a movie was selected on an earlier visit.
	onMount(() => selectedMovie.reset());
</script>

<div class="flex items-center gap-3 p-4">
	<div class="flex relative">
		<input
			id="search"
			class="border border-gray-400 rounded px-2 w-64"
			placeholder="search"
			bind:value={$filters.search}
		/>
		<i class="absolute fa fa-search text-gray-400 right-2 top-[10px]"></i>
	</div>
	<AddMovie listed={$listedMovies} />
</div>
<!-- {#if $isLoading}
	<span class="flex flex-col items-center">
		<i class="fa-solid fa-spinner text-2xl animate-spin"></i>
	</span>
{:else} -->
<div class={minimizeTable ? 'grid grid-cols-[auto_1fr] pr-8' : ''}>
	<div class="px-4 pb-0">
		<section
			class="border-gray-200 shadow-lg border-2 rounded-md max-h-[calc(100vh_-_110px)] overflow-y-scroll"
		>
			<div class="sticky top-0">
				<div
					class="h-10 grid {minimizeTable
						? 'grid-cols-[60px_300px]'
						: 'grid-cols-[60px_repeat(5,_minmax(10%,_300px))]'}
            justify-items-start items-center text-primary-900 text-sm font-semibold bg-zinc-50"
				>
					<div class=""></div>
					<div class="">Movie</div>
					{#if !minimizeTable}
						<div class="">Movie ID</div>
						<div class="">Genres</div>
						<div class="">Avg rating</div>
						<div class="">Duration</div>
					{/if}
				</div>
				<Divider class="bg-primary-900" />
			</div>

			{#each visibleMovies as movie (movie.movieId)}
				<MovieRow {movie} {minimizeTable} />
			{/each}
		</section>
	</div>
	{#if minimizeTable}
		<div>
			{#key $selectedMovie.movieId}
				<SelectedMovieDetails />
			{/key}
		</div>
	{/if}
</div>
<!-- {/if} -->
