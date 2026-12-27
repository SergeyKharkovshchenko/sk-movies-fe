<script lang="ts">
	import DataTable from '$components/DataTable.svelte';
	import type { DataTableColumn } from '$components/dataTableFeatures';
	import Toogle from '$components/Toogle.svelte';
	import { TestUserAPIService } from '$services/apiService';
	import {
		draftsProblem,
		ratingsByUser,
		summariesByUser,
		visibleSummaryUsers,
		submittedReviews,
		type Draft,
		type TopMovie,
		type TopUser
	} from '$lib/utils/testUser';
	import { onMount } from 'svelte';

	const TEST_USER_ID = 'test_user';
	const USER_COLUMN = 'user:';
	const SUMMARY_COLUMN = 'summary:';

	let movies = $state<TopMovie[]>([]);
	let drafts = $state<Record<string, Draft>>({});
	let exists = $state(false);
	let loading = $state(true);
	let busy = $state<'' | 'add' | 'delete'>('');
	let message = $state('');
	let messageIsError = $state(false);

	let showReviews = $state(false);
	let showUsers = $state(false);
	let showSummaries = $state(false);
	// Users whose summary column was switched off, one by one.
	let hiddenSummaryUsers = $state<string[]>([]);
	let topUsers = $state<TopUser[] | null>(null);
	let loadingUsers = $state(false);

	const reviews = $derived(submittedReviews(movies, drafts));
	const hasRatings = $derived(reviews.length > 0);
	const userRatings = $derived(ratingsByUser(topUsers ?? []));
	const userSummaries = $derived(summariesByUser(topUsers ?? []));
	const summaryUsers = $derived(visibleSummaryUsers(topUsers ?? [], new Set(hiddenSummaryUsers)));

	// The table has one row per movie. The review fields and one column per top user can be switched on.
	const columns = $derived.by<DataTableColumn<TopMovie>[]>(() => {
		const list: DataTableColumn<TopMovie>[] = [
			{ accessorKey: 'movieTitle', header: 'Movie', sortFn: 'text' },
			{ accessorKey: 'reviews', header: 'Reviews', sortFn: 'basic' },
			{
				id: 'averageRating',
				header: 'Avg rating',
				accessorFn: (row) => Number(row.averageRating.toFixed(1)),
				sortFn: 'basic'
			},
			{ id: 'rating', header: 'Your rating (1–10)', accessorFn: () => '', enableSorting: false }
		];
		if (showUsers) {
			for (const user of topUsers ?? []) {
				list.push({
					id: USER_COLUMN + user.userId,
					header: user.userId,
					accessorFn: (row) => userRatings[user.userId]?.[row.movieId],
					sortFn: 'basic',
					sortUndefined: 'last'
				});
			}
		}
		if (showSummaries) {
			for (const user of summaryUsers) {
				list.push({
					id: SUMMARY_COLUMN + user.userId,
					header: `${user.userId} wrote`,
					accessorFn: (row) => userSummaries[user.userId]?.[row.movieId],
					sortFn: 'text',
					sortUndefined: 'last'
				});
			}
		}
		if (showReviews) {
			list.push({
				id: 'review',
				header: 'Your review',
				accessorFn: () => '',
				enableSorting: false
			});
		}
		return list;
	});
	const customColumns = $derived(
		columns
			.map((c) => c.id as string)
			.filter(
				(id) =>
					id === 'rating' ||
					id === 'review' ||
					id?.startsWith(USER_COLUMN) ||
					id?.startsWith(SUMMARY_COLUMN)
			)
	);

	function toggleSummaryUser(userId: string) {
		hiddenSummaryUsers = hiddenSummaryUsers.includes(userId)
			? hiddenSummaryUsers.filter((id) => id !== userId)
			: [...hiddenSummaryUsers, userId];
	}

	function say(text: string, isError = false) {
		message = text;
		messageIsError = isError;
	}

	function failure(res: unknown): string | null {
		const error = (res as { error?: unknown } | null | undefined)?.error;
		if (res === undefined || res === null) return 'The backend could not be reached.';
		return typeof error === 'string' ? error : null;
	}

	async function refreshStatus() {
		const status = await TestUserAPIService.getTestUser();
		if (failure(status)) return say(`Could not read the test user: ${failure(status)}`, true);
		exists = Boolean(status.exists);
		for (const review of status.reviews ?? []) {
			if (drafts[review.movieId]) {
				drafts[review.movieId] = {
					rating: review.rating,
					summary: review.summary ?? '',
					text: review.text ?? ''
				};
				if (review.summary || review.text) showReviews = true;
			}
		}
	}

	onMount(async () => {
		const top = await TestUserAPIService.getTestUserMovies();
		if (failure(top) || !Array.isArray(top)) {
			say(`Could not load the movies: ${failure(top) ?? 'unexpected answer'}`, true);
			loading = false;
			return;
		}
		movies = top;
		drafts = Object.fromEntries(
			top.map((m: TopMovie) => [m.movieId, { rating: null, summary: '', text: '' }])
		);
		await refreshStatus();
		loading = false;
	});

	// Loaded the first time the users are switched on; the movies never change while the page is open.
	async function loadTopUsers() {
		if (topUsers || loadingUsers || !movies.length) return;
		loadingUsers = true;
		const res = await TestUserAPIService.getTestUserTopUsers(
			movies.map((m) => m.movieId),
			10
		);
		if (failure(res) || !Array.isArray(res)) {
			say(`Could not load the other users: ${failure(res) ?? 'unexpected answer'}`, true);
			showUsers = false;
			showSummaries = false;
		} else {
			topUsers = res;
		}
		loadingUsers = false;
	}

	$effect(() => {
		if (showUsers || showSummaries) loadTopUsers();
	});

	async function addUser() {
		const problem = draftsProblem(movies, drafts);
		if (problem) return say(problem, true);
		busy = 'add';
		const res = await TestUserAPIService.createTestUser(reviews);
		if (failure(res)) say(`Could not add ${TEST_USER_ID}: ${failure(res)}`, true);
		else {
			await refreshStatus();
			say(
				`${TEST_USER_ID} is in Neo4j with ${res.reviews} reviews. Open RATINGS BY USERS to see them.`
			);
		}
		busy = '';
	}

	async function deleteUser() {
		busy = 'delete';
		const res = await TestUserAPIService.deleteTestUser();
		if (failure(res)) say(`Could not delete ${TEST_USER_ID}: ${failure(res)}`, true);
		else {
			exists = false;
			say(`${TEST_USER_ID} and ${res.deleted} reviews were removed from Neo4j.`);
		}
		busy = '';
	}

	const btn =
		'rounded-md px-4 py-2 text-white aria-disabled:cursor-not-allowed aria-disabled:border aria-disabled:border-gray-400 aria-disabled:bg-transparent aria-disabled:text-gray-400';
</script>

<div class="flex flex-col gap-4 p-4">
	<header class="flex flex-wrap items-center gap-3">
		<h2 class="text-xl font-semibold">{TEST_USER_ID}</h2>
		<span
			class="rounded-full px-3 py-1 text-sm {exists
				? 'bg-green-100 text-green-800'
				: 'bg-zinc-100 text-zinc-600'}"
		>
			{exists ? 'In Neo4j' : 'Not in Neo4j'}
		</span>
	</header>

	<p class="max-w-3xl text-sm text-zinc-600">
		A made-up user for trying the similarity features. Rate some of the 10 most reviewed movies, add
		the user to Neo4j, and they appear under RATINGS BY USERS like any imported user: you can read
		their reviews, create an embedding and look for similar users. Deleting removes the user and
		their reviews again.
	</p>

	<div class="flex flex-wrap items-center gap-x-6 gap-y-3">
		<button
			type="button"
			class="{btn} bg-primary-500 hover:bg-primary-400"
			aria-disabled={!hasRatings || busy !== ''}
			onclick={() => hasRatings && busy === '' && addUser()}
		>
			{#if busy === 'add'}<i class="fa-solid fa-spinner mr-2 animate-spin"></i>{/if}
			{exists ? 'Update test_user in Neo4j' : 'Add test_user to Neo4j'}
		</button>
		<button
			type="button"
			class="{btn} bg-red-600 hover:bg-red-500"
			aria-disabled={!exists || busy !== ''}
			onclick={() => exists && busy === '' && deleteUser()}
		>
			{#if busy === 'delete'}<i class="fa-solid fa-spinner mr-2 animate-spin"></i>{/if}
			Delete test_user from Neo4j
		</button>

		<label class="flex cursor-pointer items-center gap-2 text-sm">
			<Toogle bind:checked={showReviews} />
			Review fields
		</label>
		<label class="flex cursor-pointer items-center gap-2 text-sm">
			<Toogle bind:checked={showUsers} />
			Other users' ratings
			{#if loadingUsers}<i class="fa-solid fa-spinner animate-spin text-zinc-400"></i>{/if}
		</label>
		<label class="flex cursor-pointer items-center gap-2 text-sm">
			<Toogle bind:checked={showSummaries} />
			Other users' review summaries
			{#if loadingUsers}<i class="fa-solid fa-spinner animate-spin text-zinc-400"></i>{/if}
		</label>
	</div>
	{#if showSummaries && topUsers?.length}
		<div
			class="flex flex-wrap items-center gap-2 text-sm"
			role="group"
			aria-label="Summary columns"
		>
			<span class="text-zinc-500">Columns:</span>
			{#each topUsers as user (user.userId)}
				{@const on = !hiddenSummaryUsers.includes(user.userId)}
				<button
					type="button"
					class="rounded-full border px-3 py-1 {on
						? 'border-primary-950 bg-primary-950 text-white'
						: 'border-zinc-300 text-zinc-500 hover:bg-zinc-100'}"
					aria-pressed={on}
					title={on ? 'Hide this column' : 'Show this column'}
					onclick={() => toggleSummaryUser(user.userId)}>{user.userId}</button
				>
			{/each}
		</div>
	{/if}
	{#if !hasRatings && !loading}
		<p class="text-sm text-zinc-500">Rate at least one movie to be able to add the user.</p>
	{/if}

	{#if message}
		<p
			class="text-sm {messageIsError ? 'text-red-600' : 'text-green-700'}"
			role={messageIsError ? 'alert' : 'status'}
		>
			{message}
		</p>
	{/if}

	{#if loading}
		<p class="text-zinc-500" role="status">
			<i class="fa-solid fa-spinner animate-spin"></i> Loading the most reviewed movies…
		</p>
	{:else}
		<DataTable
			data={movies}
			{columns}
			getRowId={(row) => row.movieId}
			{customColumns}
			ariaLabel="The 10 most reviewed movies with your ratings"
			emptyText="No movies found."
		>
			{#snippet cell({ columnId, row, value })}
				{#if columnId === 'rating'}
					<input
						type="number"
						min="1"
						max="10"
						step="1"
						class="w-20 rounded-md border border-zinc-300 px-2 py-1"
						aria-label="Your rating of {row.movieTitle}"
						bind:value={drafts[row.movieId].rating}
					/>
				{:else if columnId === 'review'}
					<div class="flex min-w-72 flex-col gap-1">
						<input
							type="text"
							maxlength="200"
							placeholder="Summary"
							class="rounded-md border border-zinc-300 px-2 py-1"
							aria-label="Review summary of {row.movieTitle}"
							bind:value={drafts[row.movieId].summary}
						/>
						<textarea
							rows="2"
							maxlength="5000"
							placeholder="Review"
							class="rounded-md border border-zinc-300 px-2 py-1"
							aria-label="Review text of {row.movieTitle}"
							bind:value={drafts[row.movieId].text}
						></textarea>
					</div>
				{:else if columnId.startsWith(SUMMARY_COLUMN)}
					<span class="block min-w-48 max-w-72 text-zinc-700">{value ?? '–'}</span>
				{:else}
					<span class="tabular-nums">{value ?? '–'}</span>
				{/if}
			{/snippet}
		</DataTable>
	{/if}
</div>
