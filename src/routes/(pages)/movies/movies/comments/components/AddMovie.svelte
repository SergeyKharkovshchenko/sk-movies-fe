<script lang="ts">
	import { addedMovies, moviesStore, type ListedMovie } from '$store/movies';

	let { listed }: { listed: ListedMovie[] } = $props();

	let isOpen = $state(false);
	let title = $state('');
	let suggestions = $state<ListedMovie[]>([]);
	let message = $state('');
	let recommended = $state<ListedMovie[]>([]);

	let recommendationsLoaded = $state(false);

	let showRecommended = $derived(title.trim().length < 2 && recommendationsLoaded);

	let timer: ReturnType<typeof setTimeout>;
	let latestRequest = 0;

	// Keeps the recommendations still on screen in place and fills the free spots with new ones.
	async function fillRecommended(listedIds: string[]) {
		const res = await moviesStore.getRecommendedMovies(listedIds);
		// Recommendations are a bonus: if they fail to load, the search still works.
		if (!Array.isArray(res)) return;
		const added = new Set($addedMovies.map((movie) => movie.movieId));
		const kept = recommended.filter((movie) => !added.has(movie.movieId));
		const fresh = res.filter(
			(r) => !added.has(r.movieId) && !kept.some((movie) => movie.movieId === r.movieId)
		);
		recommended = [...kept, ...fresh].slice(0, 3);
		recommendationsLoaded = true;
	}

	function open() {
		isOpen = true;
		recommended = [];
		recommendationsLoaded = false;
		fillRecommended(listed.map((movie) => movie.movieId));
	}

	// The popup stays open, so several recommendations can be added one after another.
	function addRecommended(movie: ListedMovie) {
		const listedIds = [...listed.map((m) => m.movieId), movie.movieId];
		addedMovies.add(movie);
		recommended = recommended.filter((m) => m.movieId !== movie.movieId);
		fillRecommended(listedIds);
	}

	function handleInput() {
		clearTimeout(timer);
		const request = ++latestRequest;
		suggestions = [];
		message = '';
		if (title.trim().length < 2) return;

		timer = setTimeout(async () => {
			const res = await moviesStore.searchMovies(title);
			// A slower, older search must not overwrite the suggestions for what is typed now.
			if (request !== latestRequest) return;
			if (!Array.isArray(res)) {
				message = 'Search failed. Is the backend running?';
				return;
			}
			suggestions = res
				.filter((r) => !listed.some((movie) => movie.movieId === r.movieId))
				.slice(0, 3);
			if (!suggestions.length) message = 'No other movie matches this title.';
		}, 300);
	}

	function close() {
		clearTimeout(timer);
		latestRequest++;
		isOpen = false;
		title = '';
		suggestions = [];
		message = '';
	}

	function add(movie: ListedMovie) {
		addedMovies.add(movie);
		close();
	}
</script>

<div class="relative">
	<button
		type="button"
		aria-expanded={isOpen}
		class="rounded-md bg-zinc-800 px-3 py-1 text-sm text-white hover:bg-zinc-700"
		onclick={() => (isOpen ? close() : open())}
	>
		<i class="fa-solid fa-plus mr-1"></i>Add movie
	</button>

	{#if isOpen}
		<div
			class="absolute top-full left-0 z-10 mt-1 w-72 rounded-md border border-zinc-200 bg-white p-2 shadow-lg"
		>
			<!-- svelte-ignore a11y_autofocus -->
			<input
				type="search"
				autofocus
				bind:value={title}
				oninput={handleInput}
				onkeydown={(event) => event.key === 'Escape' && close()}
				aria-label="Movie title to add"
				placeholder="Movie title"
				class="w-full rounded border border-gray-400 px-2 py-1 text-sm"
			/>
			{#if message}
				<p class="px-2 pt-2 text-sm text-zinc-500" role="status">{message}</p>
			{/if}
			{#if showRecommended}
				<p class="px-2 pt-2 text-xs font-semibold text-zinc-500 uppercase">Recommended</p>
				{#if !recommended.length}
					<p class="px-2 pt-1 text-sm text-zinc-500">
						Every movie with reviews is already in your list.
					</p>
				{/if}
				<ul class="pt-1">
					{#each recommended as movie (movie.movieId)}
						<li>
							<button
								type="button"
								class="w-full rounded px-2 py-1 text-left text-sm hover:bg-zinc-100"
								onclick={() => addRecommended(movie)}>{movie.movieTitle}</button
							>
						</li>
					{/each}
				</ul>
			{/if}
			{#if suggestions.length}
				<ul class="pt-1">
					{#each suggestions as suggestion (suggestion.movieId)}
						<li>
							<button
								type="button"
								class="w-full rounded px-2 py-1 text-left text-sm hover:bg-zinc-100"
								onclick={() => add(suggestion)}>{suggestion.movieTitle}</button
							>
						</li>
					{/each}
				</ul>
			{/if}
		</div>
	{/if}
</div>
