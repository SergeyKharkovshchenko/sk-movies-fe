<script lang="ts">
	import { untrack } from 'svelte';
	import { KnowledgeAPIService, type MovieGraphReview } from '$services/apiService';
	import { knowledgeFocus as focus } from '$store/knowledgeFocus.svelte';
	import KnowledgeAccordion from './KnowledgeAccordion.svelte';

	type Kind = 'Movie' | 'Genre' | 'User';
	type Node = { name: string; labels: string[]; properties: Record<string, string> };

	let panelOpen = $state(false);
	let names = $state<{ id: string; kind: Kind }[]>([]);
	let query = $state('');
	let selected = $state('');
	let node = $state<Node | null>(null);
	let reviews = $state<MovieGraphReview[]>([]);
	let busy = $state(false);
	let message = $state('');
	let failed = $state(false);

	// Editable copies
	let title = $state('');
	let duration = $state('');
	let plot = $state('');
	let genreName = $state('');
	let drafts = $state<MovieGraphReview[]>([]);

	let request = 0;

	const kind = $derived((node?.labels[0] ?? '') as Kind | '');
	const shown = $derived(
		names.filter((n) => n.id.toLowerCase().includes(query.trim().toLowerCase())).slice(0, 200)
	);

	function report(text: string, isError = false) {
		message = text;
		failed = isError;
	}

	// handleFetch() resolves to { error } for a rejected request and to undefined when offline.
	const problem = (res: { error?: string } | undefined) =>
		!res ? 'The backend did not answer.' : (res.error ?? '');

	$effect(() => {
		if (focus.label === 'movies') untrack(loadGraph);
	});

	// Another panel (graph, details) selected a node.
	$effect(() => {
		const wanted = focus.node;
		if (wanted && wanted !== selected && names.some((n) => n.id === wanted)) {
			untrack(() => open(wanted));
		}
	});

	async function loadGraph() {
		const res = await KnowledgeAPIService.knowledgeGraph('movies');
		if (!Array.isArray(res?.nodes)) return report('Could not load the movie graph.', true);
		names = res.nodes.map((n: { id: string; labels: string[] }) => ({
			id: n.id,
			kind: n.labels[0] as Kind
		}));
	}

	async function open(name: string) {
		selected = name;
		focus.setNode(name);
		report('');
		await reload();
	}

	async function reload() {
		const current = ++request;
		const [details, list] = await Promise.all([
			KnowledgeAPIService.knowledgeNode('movies', selected),
			KnowledgeAPIService.movieGraphReviews(selected)
		]);
		if (current !== request) return;
		if (problem(details)) {
			node = null;
			return report(problem(details), true);
		}
		node = details as Node;
		reviews = Array.isArray(list) ? list : [];
		drafts = reviews.map((r) => ({ ...r }));
		title = node.name;
		duration = node.properties.duration ?? '';
		plot = node.properties.plotSummary ?? '';
		genreName = node.name;
	}

	const movieId = $derived(node?.properties.movieId ?? '');
	const movieChanged = $derived(
		node !== null &&
			(title.trim() !== node.name ||
				duration !== (node.properties.duration ?? '') ||
				plot !== (node.properties.plotSummary ?? ''))
	);
	const reviewChanged = (i: number) => {
		const a = drafts[i];
		const b = reviews[i];
		return (
			a.rating !== b.rating || a.reviewSummary !== b.reviewSummary || a.reviewText !== b.reviewText
		);
	};

	// Runs one change, then shows the stored state again.
	async function change(
		action: () => Promise<
			{ error?: string; embedded?: boolean; embeddingError?: string } | undefined
		>,
		success: string,
		next?: string
	) {
		busy = true;
		report('');
		const res = await action();
		const error = problem(res);
		if (error) report(error, true);
		else {
			await loadGraph();
			if (next) await open(next);
			else await reload();
			report(
				res?.embedded === false
					? `${success} The similarity vectors could not be rebuilt: ${res.embeddingError ?? 'unknown error'}`
					: success
			);
		}
		busy = false;
	}

	const saveMovie = () =>
		change(
			() =>
				KnowledgeAPIService.movieGraphEditMovie({
					movieId,
					movieTitle: title.trim(),
					duration,
					plotSummary: plot
				}),
			'Movie saved.',
			title.trim()
		);

	const saveGenre = () =>
		change(
			() => KnowledgeAPIService.movieGraphRenameGenre(selected, genreName.trim()),
			'Genre renamed.',
			genreName.trim()
		);

	const saveReview = (i: number) =>
		change(
			() =>
				KnowledgeAPIService.movieGraphEditReview({
					userId: drafts[i].userId,
					movieId: drafts[i].movieId,
					rating: Number(drafts[i].rating),
					reviewSummary: drafts[i].reviewSummary,
					reviewText: drafts[i].reviewText
				}),
			'Review saved and the similarity vectors rebuilt.'
		);

	const field = 'rounded-md border border-zinc-300 px-2 py-1.5 text-xs';
	const primary =
		'rounded-md bg-zinc-800 px-3 py-1.5 text-xs text-white hover:bg-zinc-700 disabled:opacity-40';
</script>

<KnowledgeAccordion title="Movie Graph (live data)" bind:open={panelOpen}>
	<p class="mb-3 text-zinc-500">
		The movie graph itself, not a copy: changes are written straight to it. Editing a review
		rebuilds that user's similarity vectors.
	</p>
	{#if message}
		<p role={failed ? 'alert' : 'status'} class="mb-3 {failed ? 'text-red-600' : 'text-zinc-500'}">
			{message}
		</p>
	{/if}

	<div class="grid gap-4 md:grid-cols-[220px_1fr]">
		<div class="flex flex-col gap-2">
			<input
				type="search"
				class={field}
				placeholder="Search movies, genres, users"
				aria-label="Search the movie graph"
				bind:value={query}
			/>
			<ul class="max-h-96 overflow-y-auto rounded-md border border-zinc-200">
				{#each shown as n (n.id)}
					<li>
						<button
							class="flex w-full justify-between gap-2 px-3 py-1.5 text-left hover:bg-zinc-100 disabled:opacity-40"
							class:bg-zinc-200={n.id === selected}
							disabled={busy}
							onclick={() => open(n.id)}
						>
							<span class="truncate">{n.id}</span>
							<span class="text-zinc-400">{n.kind}</span>
						</button>
					</li>
				{:else}
					<li class="px-3 py-2 text-zinc-400">Nothing found.</li>
				{/each}
			</ul>
		</div>

		<div class="min-w-0">
			{#if !node}
				<p class="text-zinc-400">
					{selected ? 'Loading…' : 'Pick a movie, genre or user to edit.'}
				</p>
			{:else}
				<h3 class="mb-3 truncate text-sm font-semibold text-zinc-800">
					{node.name} <span class="font-normal text-zinc-400">{kind}</span>
				</h3>

				{#if kind === 'Movie'}
					<div class="flex flex-col gap-2">
						<label class="flex flex-col gap-1 text-zinc-500">
							Title
							<input class="{field} text-zinc-900" maxlength="200" bind:value={title} />
						</label>
						<label class="flex flex-col gap-1 text-zinc-500">
							Duration
							<input class="{field} text-zinc-900" maxlength="50" bind:value={duration} />
						</label>
						<label class="flex flex-col gap-1 text-zinc-500">
							Plot
							<textarea class="{field} text-zinc-900" rows="3" bind:value={plot}></textarea>
						</label>
						<div>
							<button
								class={primary}
								disabled={busy || !movieChanged || !title.trim()}
								onclick={saveMovie}>Save movie</button
							>
						</div>
					</div>
				{:else if kind === 'Genre'}
					<div class="flex flex-wrap items-center gap-2">
						<input class="{field} min-w-48" aria-label="Genre name" bind:value={genreName} />
						<button
							class={primary}
							disabled={busy || !genreName.trim() || genreName.trim() === node.name}
							onclick={saveGenre}>Rename genre</button
						>
					</div>
				{/if}

				{#if kind !== 'Genre'}
					<p class="mt-5 mb-2 font-semibold text-zinc-500">
						Reviews {kind === 'Movie' ? 'of this movie' : 'by this user'}
					</p>
					<ul class="flex flex-col gap-3">
						{#each drafts as draft, i (`${draft.userId}|${draft.movieId}`)}
							<li class="rounded-md border border-zinc-200 p-3">
								<p class="mb-2 font-medium text-zinc-700">
									{kind === 'Movie' ? draft.userId : draft.movieTitle}
								</p>
								<div class="flex flex-col gap-2">
									<label class="flex items-center gap-2 text-zinc-500">
										Rating
										<input
											type="number"
											min="1"
											max="10"
											class="{field} w-20 text-zinc-900"
											bind:value={draft.rating}
										/>
									</label>
									<label class="flex flex-col gap-1 text-zinc-500">
										Summary
										<input
											class="{field} text-zinc-900"
											maxlength="300"
											bind:value={draft.reviewSummary}
										/>
									</label>
									<label class="flex flex-col gap-1 text-zinc-500">
										Review
										<textarea class="{field} text-zinc-900" rows="3" bind:value={draft.reviewText}
										></textarea>
									</label>
									<div>
										<button
											class={primary}
											disabled={busy ||
												!reviewChanged(i) ||
												!(draft.rating >= 1 && draft.rating <= 10)}
											onclick={() => saveReview(i)}>Save review</button
										>
									</div>
								</div>
							</li>
						{:else}
							<li class="text-zinc-400">No reviews.</li>
						{/each}
					</ul>
				{/if}
			{/if}
		</div>
	</div>
</KnowledgeAccordion>
