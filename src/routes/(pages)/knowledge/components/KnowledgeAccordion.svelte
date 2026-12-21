<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		title,
		open = $bindable(false),
		children
	}: { title: string; open?: boolean; children: Snippet } = $props();
</script>

<!-- Same look as the "Graph View" panel. The body is hidden rather than removed, so whatever is
     in progress inside (a half-built knowledge base, an unsaved edit) survives a collapse. -->
<div class="rounded-xl border border-zinc-200 bg-white text-xs shadow-sm overflow-hidden">
	<button
		onclick={() => (open = !open)}
		aria-expanded={open}
		class="w-full flex items-center justify-between px-4 py-3 bg-zinc-50 hover:bg-zinc-100 transition-colors text-left"
	>
		<span class="font-semibold text-zinc-500 uppercase tracking-wide text-[11px]">{title}</span>
		<svg
			class="w-3.5 h-3.5 text-zinc-400 transition-transform"
			class:rotate-180={open}
			fill="none"
			stroke="currentColor"
			viewBox="0 0 24 24"
		>
			<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
		</svg>
	</button>

	<div class="px-4 py-4" class:hidden={!open}>
		{@render children()}
	</div>
</div>
