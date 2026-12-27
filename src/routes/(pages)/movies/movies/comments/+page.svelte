<script lang="ts">
	import SecondaryNavigation from '$lib/components/SecondaryNavigation.svelte';
	import { treeviewSidebarVisible } from '$store/store';
	import Headline from '$lib/components/Headline.svelte';
	import { goto } from '$lib/utils/navigate';
	import HeadlineSecondary from '$lib/components/HeadlineSecondary.svelte';
	import Movies from './components/Movies.svelte';
	import { moviesStore } from '$store/movies';
	import { onMount } from 'svelte';

	let selectedDatatype: string = $state('all');

	// "All genres" plus the genres that exist in the data, loaded from the backend.
	let genres = $state<{ genre: string; movies: number }[]>([]);
	const propertiesFilters = $derived([
		{ title: 'All genres', icon: 'fa-film', genre: 'all' },
		...genres.map((g) => ({ title: `${g.genre} (${g.movies})`, icon: 'fa-film', genre: g.genre }))
	]);

	onMount(async () => {
		genres = await moviesStore.getGenres();
	});
</script>

<div class="grid {$treeviewSidebarVisible ? 'grid-cols-[280px_1fr]' : ''}">
	{#if $treeviewSidebarVisible}
		<SecondaryNavigation>
			<Headline isSelected={true} on:handleClick={() => goto('/movies/movies/comments/')}
				>REVIEWS BY MOVIES</Headline
			>

			{#each propertiesFilters as filter (filter.genre)}
				<HeadlineSecondary
					isSelected={filter.genre === selectedDatatype}
					handleClick={() => {
						selectedDatatype = filter.genre;
					}}
					icon={filter.icon}
					disabled={false}>{filter.title}</HeadlineSecondary
				>
			{/each}

			<Headline isSelected={false} on:handleClick={() => goto('/movies/movies/recommendations')}
				>RECOMMENDATIONS</Headline
			>
			<Headline isSelected={false} on:handleClick={() => goto('/movies/movies/posters')}
				>POSTERS</Headline
			>
		</SecondaryNavigation>
	{/if}

	<div class="">
		<Movies genre={selectedDatatype} />
	</div>
</div>
