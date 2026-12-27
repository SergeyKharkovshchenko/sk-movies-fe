<script lang="ts">
	import DataTable from '$components/DataTable.svelte';
	import type { DataTableColumn } from '$components/dataTableFeatures';
	import { TestUserAPIService } from '$services/apiService';
	import {
		draftsProblem,
		ratingsByMovie,
		submittedReviews,
		topUserRows,
		type Draft,
		type TopMovie,
		type TopUser,
		type TopUserRow
	} from '$lib/utils/testUser';
	import { onMount } from 'svelte';

	const TEST_USER_ID = 'test_user';

	let movies = $state<TopMovie[]>([]);
	let drafts = $state<Record<string, Draft>>({});
	let exists = $state(false);
	let loading = $state(true);
	let busy = $state<'' | 'add' | 'delete' | 'top'>('');
	let message = $state('');
	let messageIsError = $state(false);
	let topUsers = $state<TopUser[] | null>(null);

	const reviews = $derived(submittedReviews(movies, drafts));
	const hasRatings = $derived(reviews.length > 0);

	const movieColumns: DataTableColumn<TopMovie>[] = [
		{ accessorKey: 'movieTitle', header: 'Movie', sortFn: 'text' },
		{ accessorKey: 'reviews', header: 'Reviews', sortFn: 'basic' },
		{
			id: 'averageRating',
			header: 'Avg rating',
			accessorFn: (row) => Number(row.averageRating.toFixed(1)),
			sortFn: 'basic'
		},
		{ id: 'rating', header: 'Your rating (1–10)', accessorFn: () => '', enableSorting: false },
		{ id: 'review', header: 'Your review', accessorFn: () => '', enableSorting: false }
	];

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

	async function showTopUsers() {
		const problem = draftsProblem(movies, drafts);
		if (problem) return say(problem, true);
		busy = 'top';
		const res = await TestUserAPIService.getTestUserTopUsers(
			movies.map((m) => m.movieId),
			10
		);
		if (failure(res) || !Array.isArray(res))
			say(`Could not load the users: ${failure(res) ?? 'unexpected answer'}`, true);
		else {
			topUsers = res;
			say('');
		}
		busy = '';
	}

	const rows = $derived<TopUserRow[]>(
		topUsers ? topUserRows(topUsers, movies, ratingsByMovie(reviews)) : []
	);

	// One column per movie; built when the table appears, which is after the movies are loaded.
	function userColumns(list: TopMovie[]): DataTableColumn<TopUserRow>[] {
		return [
			{ accessorKey: 'userId', header: 'User', sortFn: 'text' },
			{ accessorKey: 'rated', header: 'Rated', sortFn: 'basic' },
			{
				id: 'avgDiff',
				header: 'Avg diff to you',
				accessorFn: (row) => (row.avgDiff === null ? undefined : Number(row.avgDiff.toFixed(2))),
				sortFn: 'basic',
				sortUndefined: 'last'
			},
			...list.map(
				(m): DataTableColumn<TopUserRow> => ({
					id: m.movieId,
					header: m.movieTitle,
					accessorFn: (row) => row.ratings[m.movieId] ?? undefined,
					sortFn: 'basic',
					sortUndefined: 'last'
				})
			)
		];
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
		their reviews, create an embedding and look for similar users. Deleting removes the user, their
		reviews and their embedding again.
	</p>

	<div class="flex flex-wrap items-center gap-3">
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
		<button
			type="button"
			class="{btn} bg-zinc-800 hover:bg-zinc-700"
			aria-disabled={!hasRatings || busy !== ''}
			onclick={() => hasRatings && busy === '' && showTopUsers()}
		>
			{#if busy === 'top'}<i class="fa-solid fa-spinner mr-2 animate-spin"></i>{/if}
			Show top 10 users with ratings
		</button>
		{#if !hasRatings && !loading}
			<span class="text-sm text-zinc-500">Rate at least one movie to enable these buttons.</span>
		{/if}
	</div>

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
			columns={movieColumns}
			getRowId={(row) => row.movieId}
			customColumns={['rating', 'review']}
			ariaLabel="The 10 most reviewed movies"
			emptyText="No movies found."
		>
			{#snippet cell({ columnId, row })}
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
				{/if}
			{/snippet}
		</DataTable>
	{/if}

	{#if topUsers}
		<section class="flex flex-col gap-2" aria-label="Top users">
			<h3 class="text-base font-semibold">Top 10 users who rated these movies</h3>
			<p class="text-sm text-zinc-600">
				Their ratings of the movies above. “Avg diff to you” is the mean difference to your ratings
				on the movies you both rated; the lower it is, the closer the user is to you. Click a column
				to sort.
			</p>
			{#key topUsers}
				<DataTable
					data={rows}
					columns={userColumns(movies)}
					getRowId={(row) => row.userId}
					ariaLabel="Top users with their ratings"
					emptyText="No users rated these movies."
				/>
			{/key}
		</section>
	{/if}
</div>
