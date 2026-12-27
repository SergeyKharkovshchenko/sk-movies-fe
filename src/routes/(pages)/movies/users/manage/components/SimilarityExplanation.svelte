<script lang="ts">
	import DataTable from '$components/DataTable.svelte';
	import type { DataTableColumn } from '$components/dataTableFeatures';
	import { commentsStore } from '$store/comments';
	import {
		formatPercent,
		overlapSummary,
		ratingMatchSummary,
		type SharedMovie,
		type SimilarityExplanation
	} from '$lib/utils/similarity';

	let {
		userId,
		otherUserId,
		onOpenUser
	}: { userId: string; otherUserId: string; onOpenUser: (userId: string) => void } = $props();

	let loading = $state(true);
	let error = $state('');
	let data = $state<SimilarityExplanation | null>(null);

	const rows = $derived(data?.sharedMovies ?? []);

	const columns: DataTableColumn<SharedMovie>[] = [
		{ accessorKey: 'movieTitle', header: 'Movie', sortFn: 'text' },
		{ accessorKey: 'summary', header: () => `${userId} wrote`, sortFn: 'text' },
		{ accessorKey: 'rating', header: () => `${userId} rated`, sortFn: 'basic' },
		{ accessorKey: 'otherSummary', header: () => `${otherUserId} wrote`, sortFn: 'text' },
		{ accessorKey: 'otherRating', header: () => `${otherUserId} rated`, sortFn: 'basic' },
		{ accessorKey: 'similarity', header: 'Reviews alike', sortFn: 'basic' }
	];

	$effect(() => {
		const a = userId;
		const b = otherUserId;
		loading = true;
		error = '';
		data = null;
		commentsStore.explainSimilarity(a, b).then((res) => {
			if (a !== userId || b !== otherUserId) return;
			if (!res || res.error) error = res?.error ?? 'The backend could not be reached.';
			else data = res;
			loading = false;
		});
	});
</script>

<section
	class="flex flex-col gap-4 rounded-md border border-zinc-200 bg-white p-4"
	aria-label="Why {userId} and {otherUserId} are similar"
>
	{#if loading}
		<p class="text-zinc-500" role="status">
			<i class="fa-solid fa-spinner animate-spin"></i> Comparing the two users' reviews…
		</p>
	{:else if error}
		<p class="text-sm text-red-600" role="alert">Could not explain this match: {error}</p>
	{:else if data}
		<header class="flex flex-wrap items-center gap-3">
			<h3 class="text-base font-semibold">
				Why {userId} and {otherUserId} are {formatPercent(data.similarity)} similar
			</h3>
			<button
				type="button"
				class="ml-auto text-sm text-primary-500 underline hover:text-primary-400"
				onclick={() => onOpenUser(otherUserId)}>Open {otherUserId}</button
			>
		</header>

		<p class="text-sm text-zinc-700">{overlapSummary(data)}</p>

		<div>
			<h4 class="mb-1 text-sm font-semibold">How it was calculated</h4>
			<ol class="list-decimal space-y-1 pl-5 text-sm text-zinc-700">
				<li>
					Each review becomes a short text, <em>"Movie: what the user wrote (opinion)"</em>, where
					the opinion is a word taken from the rating, such as "mediocre" or "a masterpiece". The
					user name is never part of it.
				</li>
				<li>
					The Jina embedding model turns the text into a vector of {data.dimensions} numbers. The vector
					of the bare movie title is then subtracted, so what is left is what the user said about the
					movie, not the movie itself.
				</li>
				<li>
					For each movie both users reviewed, the two vectors are compared with
					<strong>cosine similarity</strong> (100% = the same opinion in the same words, 0% = unrelated),
					as shown in the last column below.
				</li>
				<li>
					The users' similarity is the average of those per-movie values. Here it is
					<strong>{formatPercent(data.similarity)}</strong>.
				</li>
			</ol>
		</div>

		{@const ratingSummary = ratingMatchSummary(data)}
		{#if ratingSummary}
			<div>
				<h4 class="mb-1 text-sm font-semibold">Rating match</h4>
				<p class="text-sm text-zinc-700">
					{ratingSummary}
					It is calculated directly from the ratings, without the embedding: 100% minus the average rating
					gap divided by 9, the biggest possible gap.
				</p>
			</div>
		{/if}

		<div>
			<h4 class="mb-1 text-sm font-semibold">Movie by movie</h4>
			<DataTable
				data={rows}
				{columns}
				getRowId={(row) => row.movieId}
				customColumns={['similarity']}
				maxHeight="40vh"
				ariaLabel="Review comparison per movie"
				emptyText="No shared movies."
			>
				{#snippet cell({ columnId, value })}
					{#if columnId === 'similarity'}
						{formatPercent(Number(value))}
					{:else}
						{value ?? '–'}
					{/if}
				{/snippet}
			</DataTable>
		</div>
	{/if}
</section>
