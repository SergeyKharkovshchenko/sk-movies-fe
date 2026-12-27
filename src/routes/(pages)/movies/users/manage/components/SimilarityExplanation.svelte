<script lang="ts">
	import DataTable from '$components/DataTable.svelte';
	import type { DataTableColumn } from '$components/dataTableFeatures';
	import { commentsStore } from '$store/comments';
	import {
		comparisonRows,
		formatPercent,
		overlapSummary,
		ratingMatchSummary,
		type ComparisonRow,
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

	const rows = $derived(data ? comparisonRows(data) : []);

	const columns: DataTableColumn<ComparisonRow>[] = [
		{ accessorKey: 'movieTitle', header: 'Movie', sortFn: 'text' },
		{ accessorKey: 'genres', header: 'Genres', sortFn: 'text' },
		{ accessorKey: 'rating', header: () => userId, sortFn: 'basic', sortUndefined: 'last' },
		{
			accessorKey: 'otherRating',
			header: () => otherUserId,
			sortFn: 'basic',
			sortUndefined: 'last'
		},
		{ accessorKey: 'both', header: 'In both', sortFn: 'basic' }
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
			<i class="fa-solid fa-spinner animate-spin"></i> Comparing the two profiles…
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
					For each user, up to 9 of their reviewed movies are taken (listed in the table below).
				</li>
				<li>
					Each movie becomes a short text, <em>"User | Movie | Rating"</em>, and the Jina embedding
					model turns it into a vector of {data.dimensions} numbers.
				</li>
				<li>The vectors of one user are averaged into a single taste profile, stored in Neo4j.</li>
				<li>
					The similarity is the <strong>cosine similarity</strong> of the two profiles: 100% means
					they point in exactly the same direction, 0% means they are unrelated. Here it is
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

		{#if data.sharedGenres.length}
			<div>
				<h4 class="mb-1 text-sm font-semibold">Shared genres</h4>
				<ul class="flex flex-wrap gap-2 text-sm">
					{#each data.sharedGenres as g (g.genre)}
						<li class="rounded-full bg-zinc-100 px-3 py-1">
							{g.genre}
							<span class="text-zinc-500">({g.count} vs {g.otherCount})</span>
						</li>
					{/each}
				</ul>
			</div>
		{/if}

		<div>
			<h4 class="mb-1 text-sm font-semibold">Movies the profiles were built from</h4>
			<DataTable
				data={rows}
				{columns}
				getRowId={(row) => row.movieId}
				customColumns={['rating', 'otherRating', 'both']}
				maxHeight="40vh"
				ariaLabel="Movies behind the two profiles"
				emptyText="No movies found for these profiles."
			>
				{#snippet cell({ columnId, value })}
					{#if columnId === 'both'}
						{#if value}<span class="font-medium text-green-700">✓ both</span>{/if}
					{:else}
						{value ?? '–'}
					{/if}
				{/snippet}
			</DataTable>
		</div>
	{/if}
</section>
