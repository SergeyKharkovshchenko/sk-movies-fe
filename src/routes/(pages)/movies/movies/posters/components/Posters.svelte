<script lang="ts">
	import Button from '$components/Button.svelte';
	import DataTable from '$components/DataTable.svelte';
	import type { DataTableColumn } from '$components/dataTableFeatures';
	import { filteredMovies, moviesStore } from '$store/movies';
	import { onMount } from 'svelte';

	type PosterState = { loading: boolean; data: string | null };
	type SimilarityResult = { movieId: string; similarity: number; movieTitle: string };
	type PosterMovie = { movieId: string; movieTitle: string };

	const similarityColumns: DataTableColumn<SimilarityResult>[] = [
		{ id: 'rank', header: '#', accessorFn: (_row, index) => index + 1, enableSorting: false },
		{ id: 'poster', header: 'Poster', accessorFn: (row) => row.movieId, enableSorting: false },
		{
			id: 'movie',
			header: 'Movie',
			accessorFn: (row) => row.movieTitle || getMovieTitle(row.movieId),
			sortFn: 'text'
		},
		{ accessorKey: 'movieId', header: 'Movie ID', sortFn: 'text' },
		{ accessorKey: 'similarity', header: 'Similarity', sortFn: 'basic' }
	];

	let posterMap = $state<Record<string, PosterState>>({});
	let selectedMovieId = $state<string | null>(null);
	let similarityResults = $state<SimilarityResult[]>([]);
	let loadingSimilarity = $state(false);

	let addedMovies = $state<PosterMovie[]>([]);
	let isAdding = $state(false);
	let searchTitle = $state('');
	let searchResults = $state<PosterMovie[]>([]);
	let searchMessage = $state('');
	let addMessage = $state('');

	// Reviewed movies first, then every other movie that already has or is getting a poster.
	let posterMovies = $derived<PosterMovie[]>([
		...$filteredMovies,
		...addedMovies.filter(
			(added) => !$filteredMovies.some((m: PosterMovie) => m.movieId === added.movieId)
		)
	]);

	onMount(async () => {
		await moviesStore.getAllMovies();
		const saved = await moviesStore.getSavedPosters();
		if (Array.isArray(saved)) addedMovies = saved;
		for (const movie of posterMovies) {
			loadPoster(movie.movieId);
		}
	});

	async function searchMoviesByTitle(event: SubmitEvent) {
		event.preventDefault();
		if (!searchTitle.trim()) return;
		searchMessage = 'Searching…';
		searchResults = [];
		const res = await moviesStore.searchMovies(searchTitle);
		if (!Array.isArray(res)) {
			searchMessage = 'Search failed. Is the backend running?';
			return;
		}
		searchResults = res.filter((r) => !posterMovies.some((m) => m.movieId === r.movieId));
		searchMessage = searchResults.length ? '' : 'No movies without a poster card match this title.';
	}

	async function addPoster(movie: PosterMovie) {
		addedMovies.push(movie);
		isAdding = false;
		searchTitle = '';
		searchResults = [];
		await embedAndLoad(movie.movieId);
	}

	async function loadPoster(movieId: string) {
		posterMap[movieId] = { loading: true, data: null };
		const res = await moviesStore.getPoster(movieId);
		posterMap[movieId] = { loading: false, data: res?.imageBase64 ?? null };
	}

	async function embedAndLoad(movieId: string) {
		posterMap[movieId] = { loading: true, data: null };
		addMessage = '';
		const job = await moviesStore.embedPoster(movieId);
		let data: string | null = null;
		if (job && !job.error) {
			// The backend queues the download and embedding, so wait until the image is stored.
			for (let attempt = 0; attempt < 20 && !data; attempt++) {
				if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, 1500));
				data = (await moviesStore.getPoster(movieId))?.imageBase64 ?? null;
			}
		}
		if (!data) {
			addMessage = `No poster for ${getMovieTitle(movieId)}: ${job?.error ?? 'it is not ready yet, try again later.'}`;
		}
		posterMap[movieId] = { loading: false, data };
	}

	async function findSimilar() {
		if (!selectedMovieId) return;
		loadingSimilarity = true;
		similarityResults = [];
		const res = await moviesStore.getPosterSimilarity(selectedMovieId);
		similarityResults = Array.isArray(res) ? res : [];
		loadingSimilarity = false;
		for (const result of similarityResults) {
			if (!posterMap[result.movieId]) loadPoster(result.movieId);
		}
	}

	function toggleSelect(movieId: string) {
		selectedMovieId = selectedMovieId === movieId ? null : movieId;
		similarityResults = [];
	}

	function getMovieTitle(movieId: string) {
		return posterMovies.find((m) => m.movieId === movieId)?.movieTitle ?? movieId;
	}
</script>

<div class="p-6 flex flex-col gap-8">
	<div class="flex items-center gap-4">
		<h2 class="text-xl font-semibold">Movie Posters</h2>
		<Button
			class="bg-zinc-800! hover:bg-zinc-700!"
			icon="fa-solid fa-plus"
			on:customclick={() => (isAdding = !isAdding)}>Add poster</Button
		>
		{#if selectedMovieId}
			<span class="text-sm text-zinc-500">
				Selected: <span class="font-medium text-zinc-800">{getMovieTitle(selectedMovieId)}</span>
			</span>
			<Button on:customclick={findSimilar}>Find Similar</Button>
		{/if}
	</div>

	{#if isAdding}
		<div class="flex flex-col gap-2 max-w-md">
			<form class="flex gap-2" onsubmit={searchMoviesByTitle}>
				<input
					type="search"
					bind:value={searchTitle}
					aria-label="Movie title"
					placeholder="Movie title"
					class="flex-1 rounded-md border border-zinc-300 px-3 py-2 text-sm"
				/>
				<button type="submit" class="rounded-md bg-zinc-800 px-4 py-2 text-white hover:bg-zinc-700"
					>Search</button
				>
			</form>
			{#if searchMessage}
				<p class="text-sm text-zinc-500" role="status">{searchMessage}</p>
			{/if}
			{#if searchResults.length}
				<ul class="rounded-md border border-zinc-200 divide-y divide-zinc-100">
					{#each searchResults as result (result.movieId)}
						<li>
							<button
								type="button"
								class="w-full px-3 py-2 text-left text-sm hover:bg-zinc-50"
								onclick={() => addPoster(result)}>{result.movieTitle}</button
							>
						</li>
					{/each}
				</ul>
			{/if}
		</div>
	{/if}

	{#if addMessage}
		<p class="text-sm text-red-600" role="alert">{addMessage}</p>
	{/if}

	<div class="grid grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-6">
		{#each posterMovies as movie (movie.movieId)}
			{@const state = posterMap[movie.movieId]}
			{@const isSelected = selectedMovieId === movie.movieId}
			<div class="flex flex-col gap-2">
				<button
					type="button"
					onclick={() => toggleSelect(movie.movieId)}
					class="w-full aspect-[2/3] rounded-md overflow-hidden flex items-center justify-center border-2 transition-colors
						{isSelected ? 'border-blue-500 ring-2 ring-blue-300' : 'border-zinc-200 bg-zinc-100'}"
				>
					{#if state?.loading}
						<i class="fa-solid fa-spinner animate-spin text-zinc-400 text-2xl"></i>
					{:else if state?.data}
						<img
							src="data:image/jpeg;base64,{state.data}"
							alt="Poster for {movie.movieTitle}"
							class="w-full h-full object-cover"
						/>
					{:else}
						<div class="flex flex-col items-center gap-3 p-3 text-center">
							<i class="fa-solid fa-image text-zinc-300 text-3xl"></i>
							<Button on:customclick={() => embedAndLoad(movie.movieId)}>Embed</Button>
						</div>
					{/if}
				</button>
				<p class="text-sm font-medium leading-tight line-clamp-2">{movie.movieTitle}</p>
			</div>
		{/each}
	</div>

	{#if loadingSimilarity}
		<div class="flex items-center gap-2 text-zinc-500">
			<i class="fa-solid fa-spinner animate-spin"></i>
			<span>Finding similar posters…</span>
		</div>
	{:else if similarityResults.length > 0}
		<div>
			<h3 class="text-lg font-semibold mb-3">Similar Posters</h3>
			<DataTable
				data={similarityResults}
				columns={similarityColumns}
				getRowId={(row) => row.movieId}
				customColumns={['rank', 'poster', 'similarity']}
				ariaLabel="Similar posters"
			>
				{#snippet cell({ columnId, value, row, index })}
					{#if columnId === 'rank'}
						<span class="text-zinc-400">{index + 1}</span>
					{:else if columnId === 'poster'}
						{@const poster = posterMap[row.movieId]}
						<div
							class="flex h-16 w-11 items-center justify-center overflow-hidden rounded border border-zinc-200 bg-zinc-100"
						>
							{#if poster?.data}
								<img
									src="data:image/jpeg;base64,{poster.data}"
									alt="Poster for {row.movieTitle || getMovieTitle(row.movieId)}"
									class="h-full w-full object-cover"
								/>
							{:else if poster?.loading}
								<i class="fa-solid fa-spinner animate-spin text-zinc-400"></i>
							{:else}
								<i class="fa-solid fa-image text-zinc-300"></i>
							{/if}
						</div>
					{:else if columnId === 'similarity'}
						{@const pct = (Number(value) * 100).toFixed(1)}
						<div class="flex items-center gap-2">
							<div class="h-2 max-w-32 flex-1 overflow-hidden rounded-full bg-zinc-100">
								<div class="h-full rounded-full bg-blue-500" style="width: {pct}%"></div>
							</div>
							<span class="tabular-nums text-zinc-600">{pct}%</span>
						</div>
					{/if}
				{/snippet}
			</DataTable>
		</div>
	{/if}
</div>
