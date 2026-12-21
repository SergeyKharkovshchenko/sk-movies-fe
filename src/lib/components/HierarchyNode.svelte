<script lang="ts">
	import { SvelteSet } from 'svelte/reactivity';

	export let name: string;
	export let childrenMap: Map<string, string[]>;
	export let depth = 0;
	export let expandToken = 0;
	export let collapseToken = 0;
	export let selected = '';
	export let onselect: ((name: string) => void) | undefined = undefined;
	// Names already on the path from the root down to this node (not global -- the same name
	// legitimately appearing under two different parents elsewhere in the tree is fine and not
	// a cycle). Source data can contain a genuine cycle (e.g. a mis-extracted A-parent-of-B and
	// B-parent-of-A pair) -- since this component recurses via svelte:self with no other
	// termination check, rendering a cycle without this guard recurses forever.
	export let ancestors: ReadonlySet<string> = new Set();

	let expanded = depth === 0;

	$: children = (childrenMap.get(name) ?? []).filter((child) => !ancestors.has(child));
	$: childAncestors = new Set([...ancestors, name]);
	$: childListId = `hierarchy-children-${depth}-${name.replace(/[^a-zA-Z0-9]+/g, '-')}`;
	$: if (expandToken) expanded = true;
	$: if (collapseToken) expanded = false;
	// Open the branches above the selected node so it can be seen.
	$: if (selected && hasDescendant(name, selected)) expanded = true;
	$: isSelected = selected === name;

	function hasDescendant(
		from: string,
		target: string,
		seen: Set<string> = new SvelteSet<string>()
	): boolean {
		for (const child of childrenMap.get(from) ?? []) {
			if (child === target) return true;
			if (seen.has(child)) continue;
			seen.add(child);
			if (hasDescendant(child, target, seen)) return true;
		}
		return false;
	}

	function pick() {
		onselect?.(name);
		if (children.length > 0) expanded = true;
	}
</script>

<li>
	<div class="flex items-center gap-1.5 py-0.5">
		{#if children.length > 0}
			<button
				on:click={() => (expanded = !expanded)}
				aria-label={expanded ? `Collapse ${name}` : `Expand ${name}`}
				aria-expanded={expanded}
				aria-controls={children.length > 0 ? childListId : undefined}
				class="flex w-6 h-6 shrink-0 items-center justify-center text-xs text-zinc-500
					hover:text-zinc-900 focus-visible:outline-2 focus-visible:outline-offset-2
					focus-visible:outline-primary-500 rounded-sm"
			>
				{expanded ? '▾' : '▸'}
			</button>
			<button
				on:click={pick}
				class:font-semibold={depth === 0 || isSelected}
				class:bg-zinc-200={isSelected}
				aria-current={isSelected ? 'true' : undefined}
				class="text-left hover:underline focus-visible:outline-2 focus-visible:outline-offset-2
					focus-visible:outline-primary-500 rounded-sm px-1"
			>
				{name}
			</button>
		{:else}
			<span class="w-6 shrink-0"></span>
			<button
				on:click={pick}
				class:font-semibold={depth === 0 || isSelected}
				class:bg-zinc-200={isSelected}
				aria-current={isSelected ? 'true' : undefined}
				class="text-left hover:underline focus-visible:outline-2 focus-visible:outline-offset-2
					focus-visible:outline-primary-500 rounded-sm px-1"
			>
				{name}
			</button>
		{/if}
	</div>

	{#if expanded && children.length > 0}
		<ul id={childListId} class="pl-4 border-l border-zinc-200 ml-2">
			{#each children as child (child)}
				<svelte:self
					name={child}
					{childrenMap}
					depth={depth + 1}
					{expandToken}
					{collapseToken}
					{selected}
					{onselect}
					ancestors={childAncestors}
				/>
			{/each}
		</ul>
	{/if}
</li>
