<script lang="ts">
	import DataTable from '$components/DataTable.svelte';
	import type { DataTableColumn } from '$components/dataTableFeatures';
	import { comments, commentsStore } from '$store/comments';
	import { Tabs, Tooltip } from 'bits-ui';
	import { topByEmbedding, topByRatingMatch, type SimilarUser } from '$lib/utils/similarity';
	import SimilarityExplanation from './SimilarityExplanation.svelte';

	type Review = {
		id?: string;
		movieId: string;
		movieTitle: string;
		rating: number;
		reviewDate: string;
		reviewSummary: string;
		reviewText: string;
	};

	let {
		userId,
		numberOfReviews,
		onClose,
		onSelectUser
	}: {
		userId: string;
		numberOfReviews: number;
		onClose: () => void;
		onSelectUser: (userId: string) => void;
	} = $props();

	const reviewColumns: DataTableColumn<Review>[] = [
		{ accessorKey: 'movieTitle', header: 'Movie', sortFn: 'text' },
		{ accessorKey: 'rating', header: 'Rating', sortFn: 'basic' },
		{ accessorKey: 'reviewDate', header: 'Date', sortFn: 'text' },
		{ id: 'review', header: 'Review', accessorFn: (row) => row.reviewSummary, enableSorting: false }
	];
	const embeddingColumns: DataTableColumn<SimilarUser>[] = [
		{ accessorKey: 'rank', header: '#', sortFn: 'basic' },
		{ accessorKey: 'userId', header: 'User', sortFn: 'text' },
		{ accessorKey: 'similarity', header: 'Embedding similarity', sortFn: 'basic' }
	];
	const ratingColumns: DataTableColumn<SimilarUser>[] = [
		{ accessorKey: 'rank', header: '#', sortFn: 'basic' },
		{ accessorKey: 'userId', header: 'User', sortFn: 'text' },
		{ accessorKey: 'ratingMatch', header: 'Rating match', sortFn: 'basic', sortUndefined: 'last' },
		{ accessorKey: 'sharedMovieCount', header: 'Shared movies', sortFn: 'basic' }
	];

	let tab = $state('reviews');
	let loadingReviews = $state(false);
	let hasEmbedding = $state<boolean | null>(null);
	let statusFailed = $state(false);
	let creating = $state(false);
	let searching = $state(false);
	let message = $state('');
	let similar = $state<SimilarUser[] | null>(null);
	let explainedUserId = $state<string | null>(null);

	// Users with an embedding are fetched together (the backend adds the rating match to each), then the
	// two tables each show their own top 3.
	const SIMILAR_USERS_SHOWN = 3;
	const SIMILAR_CANDIDATES = 50;

	const byEmbedding = $derived(topByEmbedding(similar ?? [], SIMILAR_USERS_SHOWN));
	const byRating = $derived(topByRatingMatch(similar ?? [], SIMILAR_USERS_SHOWN));

	const reviews = $derived<Review[]>(Array.isArray($comments[userId]) ? $comments[userId] : []);

	$effect(() => {
		const id = userId;
		tab = 'reviews';
		similar = null;
		explainedUserId = null;
		message = '';
		hasEmbedding = null;
		creating = false;
		searching = false;

		if (!$comments[id]) {
			loadingReviews = true;
			commentsStore.getAllCommentsByUser(id).finally(() => {
				if (id === userId) loadingReviews = false;
			});
		} else {
			loadingReviews = false;
		}
		checkStatus(id);
	});

	async function checkStatus(id: string) {
		statusFailed = false;
		hasEmbedding = null;
		const res = await commentsStore.getEmbeddingStatus(id);
		if (id !== userId) return;
		if (!res || res.error || typeof res.hasEmbedding !== 'boolean') statusFailed = true;
		else hasEmbedding = res.hasEmbedding;
	}

	async function createEmbedding() {
		if (statusFailed) return checkStatus(userId);
		if (hasEmbedding !== false || creating) return;
		const id = userId;
		creating = true;
		message = '';
		const res = await commentsStore.handleCreateEmbeddings(id);
		if (id !== userId) return;
		const failure = Array.isArray(res) ? res.find((r) => r?.error) : res?.error ? res : undefined;
		if (!res || failure) {
			message = `Could not create the embedding: ${failure?.error ?? 'backend not reachable'}`;
		} else {
			const status = await commentsStore.getEmbeddingStatus(id);
			if (id === userId) hasEmbedding = Boolean(status?.hasEmbedding);
		}
		creating = false;
	}

	async function findSimilar() {
		if (!hasEmbedding || searching) return;
		const id = userId;
		searching = true;
		message = '';
		const res = await commentsStore.findMostSimilarUsers(id, SIMILAR_CANDIDATES);
		if (id !== userId) return;
		const rows = Array.isArray(res) ? res.filter((r) => r?.userId && r?.similarity != null) : [];
		const failure = Array.isArray(res) ? res.find((r) => r?.error) : undefined;
		similar = rows;
		explainedUserId = null;
		if (failure) message = `Search failed: ${failure.error}`;
		else if (!rows.length) message = 'No other user has an embedding yet, so nothing to compare.';
		searching = false;
	}

	const tabClass =
		'rounded-t-md border border-transparent px-4 py-2 text-sm data-[state=active]:border-zinc-200 data-[state=active]:border-b-white data-[state=active]:bg-white data-[state=active]:font-semibold -mb-px';
	const btn =
		'rounded-md bg-primary-950 px-4 py-2 text-white hover:bg-primary-900 aria-disabled:cursor-not-allowed aria-disabled:bg-transparent aria-disabled:text-gray-400 aria-disabled:border aria-disabled:border-gray-400 aria-disabled:hover:bg-transparent';
	const tip = 'rounded-sm bg-primary-950 px-2 py-1 text-sm text-white max-w-xs shadow-lg';
</script>

<section class="flex min-w-0 flex-col" aria-label="Reviews by {userId}">
	<header class="mb-3 flex items-center gap-3">
		<h2 class="text-lg font-semibold">{userId}</h2>
		<span class="text-sm text-zinc-500">{numberOfReviews} reviews</span>
		<button
			type="button"
			aria-label="Close user panel"
			class="ml-auto px-2 py-1 text-zinc-400 hover:text-red-500"
			onclick={onClose}><i class="fa-solid fa-circle-xmark text-xl"></i></button
		>
	</header>

	<Tabs.Root bind:value={tab}>
		<Tabs.List class="flex gap-1 border-b border-zinc-200">
			<Tabs.Trigger value="reviews" class={tabClass}>Reviews</Tabs.Trigger>
			<Tabs.Trigger value="similar" class={tabClass}>Similar users</Tabs.Trigger>
		</Tabs.List>

		<Tabs.Content value="reviews" class="pt-4">
			{#if loadingReviews}
				<p class="text-zinc-500" role="status">
					<i class="fa-solid fa-spinner animate-spin"></i> Loading reviews…
				</p>
			{:else}
				<DataTable
					data={reviews}
					columns={reviewColumns}
					getRowId={(row) => row.id ?? row.movieId}
					customColumns={['review']}
					maxHeight="75vh"
					ariaLabel="Reviews by {userId}"
					emptyText="This user has no reviews."
				>
					{#snippet cell({ row })}
						<p class="font-medium">{row.reviewSummary}</p>
						<p class="line-clamp-3 max-w-xl text-zinc-600" title={row.reviewText}>
							{row.reviewText}
						</p>
					{/snippet}
				</DataTable>
			{/if}
		</Tabs.Content>

		<Tabs.Content value="similar" class="flex flex-col gap-4 pt-4">
			<Tooltip.Provider>
				<div class="flex flex-wrap items-center gap-3">
					<Tooltip.Root delayDuration={0}>
						<Tooltip.Trigger
							class={btn}
							aria-disabled={(hasEmbedding !== false && !statusFailed) || creating}
							onclick={createEmbedding}
						>
							{#if creating}<i class="fa-solid fa-spinner mr-2 animate-spin"></i>{/if}
							{statusFailed ? 'Retry status check' : 'Create embedding'}
						</Tooltip.Trigger>
						<Tooltip.Portal>
							<Tooltip.Content sideOffset={8} class={tip}>
								{#if statusFailed}
									Could not check whether an embedding exists (backend unreachable or outdated).
									Click to retry.
								{:else if hasEmbedding}
									This user already has an embedding, so there is nothing to create. It is made of
									one vector per review, stored on the reviews in Neo4j.
								{:else if hasEmbedding === null}
									Checking whether an embedding exists…
								{:else}
									Embeds what this user wrote about each movie with Jina, one vector per review. The
									user name is not part of it. It is needed before similar users can be found.
								{/if}
							</Tooltip.Content>
						</Tooltip.Portal>
					</Tooltip.Root>

					<Tooltip.Root delayDuration={0}>
						<Tooltip.Trigger
							class={btn}
							aria-disabled={!hasEmbedding || searching}
							onclick={findSimilar}
						>
							{#if searching}<i class="fa-solid fa-spinner mr-2 animate-spin"></i>{/if}
							Find similar users
						</Tooltip.Trigger>
						<Tooltip.Portal>
							<Tooltip.Content sideOffset={8} class={tip}>
								{hasEmbedding
									? 'Ranks other users by how alike their reviews of the same movies are (cosine similarity); the rating match compares the ratings directly.'
									: 'Create this user’s embedding first.'}
							</Tooltip.Content>
						</Tooltip.Portal>
					</Tooltip.Root>
				</div>
			</Tooltip.Provider>

			{#if message}
				<p class="text-sm text-zinc-600" role="status">{message}</p>
			{/if}

			{#if similar?.length}
				<div class="grid gap-6 lg:grid-cols-2">
					<div class="flex flex-col gap-1">
						<h4 class="text-sm font-semibold">Most similar by embedding</h4>
						{@render similarTable(
							byEmbedding,
							embeddingColumns,
							'Users similar to ' + userId + ' by embedding'
						)}
					</div>
					<div class="flex flex-col gap-1">
						<h4 class="text-sm font-semibold">Closest by ratings</h4>
						{@render similarTable(byRating, ratingColumns, 'Users rating like ' + userId)}
					</div>
				</div>
				{#if explainedUserId}
					{#key explainedUserId}
						<SimilarityExplanation
							{userId}
							otherUserId={explainedUserId}
							onOpenUser={onSelectUser}
						/>
					{/key}
				{:else}
					<p class="text-sm text-zinc-500">Click a row to see why this user is similar.</p>
				{/if}
			{/if}
		</Tabs.Content>
	</Tabs.Root>
</section>

{#snippet similarTable(rows: SimilarUser[], columns: DataTableColumn<SimilarUser>[], label: string)}
	<DataTable
		data={rows}
		{columns}
		getRowId={(row) => row.userId}
		customColumns={['similarity', 'ratingMatch']}
		onRowClick={(row) => (explainedUserId = explainedUserId === row.userId ? null : row.userId)}
		selectedRowId={explainedUserId}
		ariaLabel={label}
		emptyText="No users to compare."
	>
		{#snippet cell({ columnId, value, row })}
			{#if value === undefined || value === null}
				<span class="text-zinc-400">–</span>
			{:else}
				{@const pct = (Number(value) * 100).toFixed(1)}
				<div
					class="flex items-center gap-2"
					title={columnId === 'ratingMatch'
						? `Ratings differ by ${row.avgRatingGap?.toFixed(1)} points on average over ${row.sharedMovieCount} shared movies`
						: undefined}
				>
					<div class="h-2 max-w-32 flex-1 overflow-hidden rounded-full bg-zinc-100">
						<div
							class="h-full rounded-full {columnId === 'ratingMatch'
								? 'bg-green-600'
								: 'bg-blue-500'}"
							style="width: {pct}%"
						></div>
					</div>
					<span class="tabular-nums text-zinc-600">{pct}%</span>
				</div>
			{/if}
		{/snippet}
	</DataTable>
{/snippet}
