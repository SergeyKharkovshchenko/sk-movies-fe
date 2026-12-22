<script lang="ts">
	import { untrack } from 'svelte';
	import { KnowledgeAPIService } from '$services/apiService';
	import {
		STATUS_CLASS,
		STATUS_LABEL,
		barParts,
		canResume,
		canRetryFailed,
		chunkSummary,
		errorText,
		finalizeView,
		isActiveBuild,
		messageCounts,
		messageView,
		responseError,
		stuckHint,
		type BuildMessage,
		type KgBuild
	} from '$lib/utils/builds';

	let { label, building = false }: { label: string; building?: boolean } = $props();

	const POLL_MS = 3000;

	let builds = $state<KgBuild[]>([]);
	let selectedId = $state<string | null>(null);
	let messages = $state<BuildMessage[]>([]);
	let loaded = $state(false);
	let busy = $state(false);
	let note = $state('');
	let error = $state('');

	// Plain variables on purpose: the poll timer reads them, and writing them must not re-run the effect.
	let anyActive = false;
	let picked = false; // the user chose a build, so stop following the newest one

	const selected = $derived(builds.find((b) => b.id === selectedId) ?? null);
	const hint = $derived(selected ? stuckHint(selected) : null);

	async function refresh() {
		const l = label.trim();
		if (!l) return;
		try {
			const list = await KnowledgeAPIService.knowledgeBuilds(l);
			const bad = responseError(list);
			if (bad || !Array.isArray(list)) throw new Error(bad ?? 'unexpected reply from the backend');
			builds = list as KgBuild[];
			anyActive = builds.some(isActiveBuild);
			if (!picked || !builds.some((b) => b.id === selectedId)) selectedId = builds[0]?.id ?? null;

			if (selectedId) {
				const rows = await KnowledgeAPIService.knowledgeBuildChunks(selectedId);
				const badRows = responseError(rows);
				if (badRows || !Array.isArray(rows)) throw new Error(badRows ?? 'unexpected reply');
				messages = rows as BuildMessage[];
			} else {
				messages = [];
			}
			error = '';
		} catch (e) {
			anyActive = false;
			error = `Could not load builds: ${errorText(e)}`;
		} finally {
			loaded = true;
		}
	}

	// Load when the label changes or a build starts or ends, and keep polling while something is running.
	$effect(() => {
		void label;
		void building;
		untrack(() => {
			picked = false;
			selectedId = null;
			messages = [];
			note = '';
			void refresh();
		});
		const timer = setInterval(() => {
			if (anyActive || building) void refresh();
		}, POLL_MS);
		return () => clearInterval(timer);
	});

	async function select(b: KgBuild) {
		picked = true;
		selectedId = b.id;
		messages = [];
		note = '';
		await refresh();
	}

	async function act(kind: 'resume' | 'retry', b: KgBuild) {
		busy = true;
		note = '';
		try {
			const res = (await (kind === 'resume'
				? KnowledgeAPIService.knowledgeBuildResume(b.id)
				: KnowledgeAPIService.knowledgeBuildRetryFailed(b.id))) as Record<string, unknown>;
			const bad = responseError(res);
			if (bad) throw new Error(bad);
			note =
				kind === 'resume'
					? String(res?.message ?? 'Done.')
					: Number(res?.requeued ?? 0) > 0
						? `${res.requeued} failed chunks queued again.`
						: String(res?.message ?? 'Nothing to retry.');
			await refresh();
		} catch (e) {
			note = `Failed: ${errorText(e)}`;
		} finally {
			busy = false;
		}
	}

	const when = (iso: string) => new Date(iso).toLocaleString();
</script>

<!-- Both lists are 6 rows high (6 x h-7 = 10.5rem) and scroll when there are more. -->
<div class="space-y-2 rounded-lg border border-zinc-200 bg-white p-3">
	<div class="flex items-center justify-between">
		<h3 class="font-semibold text-zinc-700">Build monitor</h3>
		<button
			onclick={() => void refresh()}
			class="rounded border border-zinc-200 px-2 py-0.5 text-zinc-600 hover:bg-zinc-50"
			>Refresh</button
		>
	</div>
	<p class="text-zinc-400">
		Extraction runs on a queue: each chunk is one message, retried up to 3 times, and a build keeps
		going without a chunk that keeps failing. Closing this page does not stop it.
	</p>

	{#if error}<p class="text-red-600">{error}</p>{/if}

	{#if !loaded}
		<p class="text-zinc-400">Loading…</p>
	{:else if builds.length === 0}
		{#if !error}<p class="text-zinc-400">No builds yet for "{label}".</p>{/if}
	{:else}
		<div>
			<h4 class="mb-1 font-medium text-zinc-500">Builds</h4>
			<ul
				class="max-h-[10.5rem] divide-y divide-zinc-100 overflow-y-auto rounded-md border border-zinc-200"
				aria-label="Builds"
			>
				{#each builds as b (b.id)}
					{@const parts = barParts(b)}
					<li>
						<button
							onclick={() => select(b)}
							aria-pressed={selectedId === b.id}
							class="flex h-7 w-full items-center gap-2 px-2 text-left hover:bg-zinc-50 {selectedId ===
							b.id
								? 'bg-zinc-50'
								: ''}"
						>
							<span
								class="w-28 shrink-0 rounded px-1.5 py-0.5 text-center font-medium {STATUS_CLASS[
									b.status
								]}">{STATUS_LABEL[b.status]}</span
							>
							<span class="min-w-0 flex-1 truncate text-zinc-600">{chunkSummary(b)}</span>
							<span
								class="flex h-1.5 w-20 shrink-0 overflow-hidden rounded bg-zinc-100"
								role="progressbar"
								aria-valuemin="0"
								aria-valuemax="100"
								aria-valuenow={Math.round(parts.done + parts.failed)}
								aria-label="Build progress"
							>
								<span class="bg-emerald-500" style="width: {parts.done}%"></span>
								<span class="bg-red-500" style="width: {parts.failed}%"></span>
							</span>
							<span class="hidden shrink-0 text-zinc-400 sm:inline">{when(b.createdAt)}</span>
						</button>
					</li>
				{/each}
			</ul>
		</div>

		{#if selected}
			{@const fin = finalizeView(selected)}
			<div class="space-y-1">
				<h4 class="font-medium text-zinc-500">
					Queue messages ({messages.length + 1}): {messageCounts(messages)}, finalize {fin.label.toLowerCase()}
				</h4>
				<ul
					class="max-h-[10.5rem] divide-y divide-zinc-100 overflow-y-auto rounded-md border border-zinc-200"
					aria-label="Queue messages of the selected build"
				>
					{#each messages as m (m.sectionIndex + ':' + m.chunk)}
						{@const v = messageView(m)}
						<li class="flex h-7 items-center gap-2 px-2">
							<span
								class="w-20 shrink-0 rounded px-1.5 py-0.5 text-center font-medium {v.className}"
								>{v.label}</span
							>
							<span class="min-w-0 flex-1 truncate text-zinc-700" title={m.section}
								>{m.section} · chunk {m.chunk}</span
							>
							{#if m.error}
								<span class="min-w-0 max-w-[45%] truncate text-red-600" title={m.error}
									>{m.error}</span
								>
							{:else if m.status === 'DONE'}
								<span class="shrink-0 text-zinc-400"
									>{m.accepted} links{m.rejected > 0 ? `, ${m.rejected} for review` : ''}</span
								>
							{/if}
						</li>
					{/each}
					<li class="flex h-7 items-center gap-2 bg-zinc-50 px-2">
						<span
							class="w-20 shrink-0 rounded px-1.5 py-0.5 text-center font-medium {fin.className}"
							>{fin.label}</span
						>
						<span class="min-w-0 flex-1 truncate text-zinc-700"
							>Finalize: embed, reconcile, publish ontology</span
						>
						{#if selected.error}
							<span class="min-w-0 max-w-[45%] truncate text-red-600" title={selected.error}
								>{selected.error}</span
							>
						{/if}
					</li>
				</ul>
			</div>

			<div class="space-y-1">
				<p class="text-zinc-500">
					{selected.acceptedTriples} links stored · {selected.rejectedTriples} for review · updated
					{when(selected.updatedAt)}
				</p>
				{#if hint}<p class="text-amber-700">{hint}</p>{/if}
				<div class="flex flex-wrap items-center gap-2">
					{#if canResume(selected)}
						<button
							onclick={() => act('resume', selected)}
							disabled={busy}
							class="rounded-md border border-zinc-300 px-2 py-1 hover:bg-zinc-50 disabled:opacity-40"
							>Resume</button
						>
					{/if}
					{#if canRetryFailed(selected)}
						<button
							onclick={() => act('retry', selected)}
							disabled={busy}
							class="rounded-md bg-zinc-800 px-2 py-1 text-white hover:bg-zinc-700 disabled:opacity-40"
							>Retry failed chunks</button
						>
					{/if}
					{#if note}<span class="text-zinc-500">{note}</span>{/if}
				</div>
			</div>
		{/if}
	{/if}
</div>
