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
		isActiveBuild,
		responseError,
		stuckHint,
		type KgBuild,
		type KgBuildDetail
	} from '$lib/utils/builds';

	let { label, building = false }: { label: string; building?: boolean } = $props();

	const POLL_MS = 3000;

	let builds = $state<KgBuild[]>([]);
	let openId = $state<string | null>(null);
	let detail = $state<KgBuildDetail | null>(null);
	let loaded = $state(false);
	let busy = $state(false);
	let message = $state('');
	let error = $state('');

	// Plain variable on purpose: the poll timer reads it, and writing it must not re-run the effect.
	let anyActive = false;

	async function refresh() {
		const l = label.trim();
		if (!l) return;
		try {
			const list = await KnowledgeAPIService.knowledgeBuilds(l);
			const bad = responseError(list);
			if (bad || !Array.isArray(list)) throw new Error(bad ?? 'unexpected reply from the backend');
			builds = list as KgBuild[];
			anyActive = builds.some(isActiveBuild);
			if (openId) {
				const one = await KnowledgeAPIService.knowledgeBuild(openId);
				const badOne = responseError(one);
				if (badOne) throw new Error(badOne);
				detail = one as KgBuildDetail;
			}
			error = '';
		} catch (e) {
			anyActive = false;
			error = `Could not load builds: ${errorText(e)}`;
		} finally {
			loaded = true;
		}
	}

	// Load when the label changes or a build starts/ends, and keep polling while something is running.
	$effect(() => {
		void label;
		void building;
		untrack(() => {
			openId = null;
			detail = null;
			message = '';
			void refresh();
		});
		const timer = setInterval(() => {
			if (anyActive || building) void refresh();
		}, POLL_MS);
		return () => clearInterval(timer);
	});

	async function toggle(b: KgBuild) {
		message = '';
		if (openId === b.id) {
			openId = null;
			detail = null;
			return;
		}
		openId = b.id;
		detail = null;
		await refresh();
	}

	async function act(kind: 'resume' | 'retry', b: KgBuild) {
		busy = true;
		message = '';
		try {
			const res = (await (kind === 'resume'
				? KnowledgeAPIService.knowledgeBuildResume(b.id)
				: KnowledgeAPIService.knowledgeBuildRetryFailed(b.id))) as Record<string, unknown>;
			const bad = responseError(res);
			if (bad) throw new Error(bad);
			message =
				kind === 'resume'
					? String(res?.message ?? 'Done.')
					: Number(res?.requeued ?? 0) > 0
						? `${res.requeued} failed chunks queued again.`
						: String(res?.message ?? 'Nothing to retry.');
			await refresh();
		} catch (e) {
			message = `Failed: ${errorText(e)}`;
		} finally {
			busy = false;
		}
	}

	const when = (iso: string) => new Date(iso).toLocaleString();
</script>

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
		Extraction runs on a queue: each chunk is retried up to 3 times, and a build keeps going without
		a chunk that keeps failing. Closing this page does not stop it.
	</p>

	{#if error}<p class="text-red-600">{error}</p>{/if}

	{#if !loaded}
		<p class="text-zinc-400">Loading…</p>
	{:else if builds.length === 0}
		{#if !error}<p class="text-zinc-400">No builds yet for "{label}".</p>{/if}
	{:else}
		<ul class="space-y-1">
			{#each builds as b (b.id)}
				{@const parts = barParts(b)}
				{@const hint = stuckHint(b)}
				<li class="rounded-md border border-zinc-100">
					<button
						onclick={() => toggle(b)}
						aria-expanded={openId === b.id}
						class="flex w-full flex-wrap items-center gap-x-3 gap-y-1 px-2 py-1.5 text-left hover:bg-zinc-50"
					>
						<span class="rounded px-1.5 py-0.5 font-medium {STATUS_CLASS[b.status]}"
							>{STATUS_LABEL[b.status]}</span
						>
						<span class="text-zinc-600">{chunkSummary(b)}</span>
						<span class="ml-auto text-zinc-400">{when(b.createdAt)}</span>
						<span
							class="flex h-1.5 w-full overflow-hidden rounded bg-zinc-100"
							role="progressbar"
							aria-valuemin="0"
							aria-valuemax="100"
							aria-valuenow={Math.round(parts.done + parts.failed)}
							aria-label="Build progress"
						>
							<span class="bg-emerald-500" style="width: {parts.done}%"></span>
							<span class="bg-red-500" style="width: {parts.failed}%"></span>
						</span>
					</button>

					{#if openId === b.id}
						<div class="space-y-2 border-t border-zinc-100 px-2 py-2">
							<dl class="grid grid-cols-2 gap-x-4 gap-y-0.5 sm:grid-cols-4">
								<div>
									<dt class="text-zinc-400">Done</dt>
									<dd>{b.doneChunks}</dd>
								</div>
								<div>
									<dt class="text-zinc-400">Failed</dt>
									<dd>{b.failedChunks}</dd>
								</div>
								<div>
									<dt class="text-zinc-400">Waiting</dt>
									<dd>{b.pendingChunks}</dd>
								</div>
								<div>
									<dt class="text-zinc-400">Links stored</dt>
									<dd>{b.acceptedTriples}</dd>
								</div>
								<div>
									<dt class="text-zinc-400">For review</dt>
									<dd>{b.rejectedTriples}</dd>
								</div>
								<div class="col-span-2">
									<dt class="text-zinc-400">Updated</dt>
									<dd>{when(b.updatedAt)}</dd>
								</div>
							</dl>

							{#if b.error}<p class="text-red-600">{b.error}</p>{/if}
							{#if hint}<p class="text-amber-700">{hint}</p>{/if}

							{#if detail && detail.id === b.id && detail.failedChunkList.length > 0}
								<div class="max-h-48 overflow-auto rounded-md border border-zinc-200">
									<table class="w-full min-w-[28rem] text-left">
										<thead class="sticky top-0 bg-zinc-50 text-zinc-500">
											<tr>
												<th class="px-2 py-1 font-medium">Section</th>
												<th class="px-2 py-1 font-medium">Chunk</th>
												<th class="px-2 py-1 font-medium">Tries</th>
												<th class="px-2 py-1 font-medium">Last error</th>
											</tr>
										</thead>
										<tbody>
											{#each detail.failedChunkList as f, i (i)}
												<tr class="border-t border-zinc-100 align-top">
													<td class="px-2 py-1">{f.section}</td>
													<td class="px-2 py-1">{f.chunk}</td>
													<td class="px-2 py-1">{f.attempts}</td>
													<td class="px-2 py-1 text-red-600">{f.error ?? ''}</td>
												</tr>
											{/each}
										</tbody>
									</table>
								</div>
							{/if}

							<div class="flex flex-wrap items-center gap-2">
								{#if canResume(b)}
									<button
										onclick={() => act('resume', b)}
										disabled={busy}
										class="rounded-md border border-zinc-300 px-2 py-1 hover:bg-zinc-50 disabled:opacity-40"
										>Resume</button
									>
								{/if}
								{#if canRetryFailed(b)}
									<button
										onclick={() => act('retry', b)}
										disabled={busy}
										class="rounded-md bg-zinc-800 px-2 py-1 text-white hover:bg-zinc-700 disabled:opacity-40"
										>Retry failed chunks</button
									>
								{/if}
								{#if message}<span class="text-zinc-500">{message}</span>{/if}
							</div>
						</div>
					{/if}
				</li>
			{/each}
		</ul>
	{/if}
</div>
