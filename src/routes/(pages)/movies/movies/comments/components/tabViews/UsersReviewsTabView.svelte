<script lang="ts">
	import Button from '$components/Button.svelte';
	import { comments, moviesStore, selectedMovie } from '$store/movies';

	// moviesStore.getPoster() goes through handleFetch(), which has no explicit return type (it's
	// effectively `any`) -- this interface is just the one field actually read below.
	let poster = $state<{ imageBase64?: string } | undefined>();

	// $effect callbacks must be synchronous (return void or a cleanup function) -- an async
	// callback implicitly returns a Promise, which doesn't type-check. Delegate to an async
	// helper instead, called from within the (still synchronous) effect.
	async function loadPoster(movieId: string) {
		poster = await moviesStore.getPoster(movieId);
	}

	$effect(() => {
		if ($selectedMovie?.movieId) {
			loadPoster($selectedMovie.movieId);
		}
	});

	async function embedPoster() {
		await moviesStore.embedPoster($selectedMovie.movieId);
		poster = await moviesStore.getPoster($selectedMovie.movieId);
	}
	// undefined: still loading, null: the request failed, otherwise the reviews.
	const loaded = $derived<any[] | null | undefined>($comments[$selectedMovie.movieId]);
	const reviews = $derived<any[]>(loaded ?? []);
</script>

<div class="flex gap-6 p-4">
	<aside class="w-48 shrink-0 lg:w-56">
		{#key $selectedMovie}
			{#if poster?.imageBase64}
				<img
					class="w-full rounded-sm shadow-md"
					src="data:image/jpeg;base64,{poster.imageBase64}"
					alt="Poster of {$selectedMovie.movieTitle}"
				/>
			{:else}
				<Button on:customclick={embedPoster}>Embed</Button>
			{/if}
		{/key}
	</aside>

	<div class="flex max-h-[calc(88vh-8rem)] min-w-0 flex-1 flex-col gap-4 overflow-y-auto pr-2">
		{#each reviews as comment (comment.id)}
			<article class="border-b border-zinc-200 pb-4" aria-label="Review by {comment.userId}">
				<header class="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-zinc-600">
					<span class="font-medium text-zinc-900">{comment.userId}</span>
					<span class="rounded-sm bg-zinc-100 px-2 py-0.5 tabular-nums">{comment.rating}/10</span>
					<span>{comment.reviewDate}</span>
					{#if comment.spoiler}
						<span class="rounded-sm bg-amber-100 px-2 py-0.5 text-amber-800">Spoiler</span>
					{/if}
				</header>
				<h4 class="mt-1 font-bold">{comment.reviewSummary}</h4>
				{#if comment.reviewText}
					<p class="mt-1 text-sm whitespace-pre-line text-zinc-700">{comment.reviewText}</p>
				{/if}
			</article>
		{:else}
			{#if loaded === undefined}
				<p class="text-zinc-500" role="status">Loading the reviews…</p>
			{:else if loaded === null}
				<p class="text-red-600" role="alert">
					Could not load the reviews. Click the movie again to retry.
				</p>
			{:else}
				<p class="text-zinc-500">No reviews for this movie yet.</p>
			{/if}
		{/each}
	</div>
</div>
