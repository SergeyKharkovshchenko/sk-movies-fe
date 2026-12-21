<script lang="ts">
	import { onMount } from 'svelte';
	import { KnowledgeAPIService } from '$services/apiService';
	import { knowledgeFocus as focus } from '$store/knowledgeFocus.svelte';

	let state = $state<'idle' | 'loading' | 'ok' | 'error'>('idle');

	async function refresh() {
		state = 'loading';
		try {
			const res = await KnowledgeAPIService.knowledgeLabels();
			const list = Array.isArray(res) ? res : res?.labels;
			if (!Array.isArray(list)) throw new Error('no list');
			focus.setLabels(list);
			state = 'ok';
		} catch {
			state = 'error';
		}
	}

	onMount(refresh);
</script>

<!-- The one place a knowledge base is chosen: the editor, graph view and hierarchy tree below
     all show whatever is picked here. -->
<div
	class="flex flex-wrap items-center gap-2 rounded-xl border border-zinc-200 bg-white px-4 py-3 text-xs shadow-sm"
>
	<label for="kb-picker" class="font-medium text-zinc-600">Knowledge base</label>
	<select
		id="kb-picker"
		value={focus.label}
		onchange={(e) => focus.setLabel(e.currentTarget.value)}
		disabled={focus.labels.length === 0}
		class="rounded-md border border-zinc-300 bg-white px-2 py-1.5 text-xs disabled:opacity-50"
	>
		{#each focus.labels as l (l)}
			<option value={l}>{l}</option>
		{/each}
	</select>
	<button
		onclick={refresh}
		disabled={state === 'loading'}
		class="flex items-center gap-1 rounded-md border border-zinc-300 px-2.5 py-1 text-zinc-700 hover:bg-zinc-100 disabled:opacity-40"
	>
		{#if state === 'loading'}
			<span
				class="h-2.5 w-2.5 animate-spin rounded-full border-2 border-zinc-400 border-t-transparent"
			></span>
		{/if}
		Refresh
	</button>
	{#if state === 'error'}
		<span role="alert" class="text-red-600">Could not load the knowledge bases.</span>
	{:else if state === 'ok' && focus.labels.length === 0}
		<span class="text-zinc-400">No knowledge bases found.</span>
	{:else}
		<span class="text-zinc-400">Used by the editor, graph view and hierarchy tree below.</span>
	{/if}
</div>
