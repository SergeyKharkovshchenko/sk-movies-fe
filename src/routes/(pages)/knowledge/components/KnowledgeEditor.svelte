<script lang="ts">
	import { untrack } from 'svelte';
	import { KnowledgeAPIService } from '$services/apiService';
	import { knowledgeFocus as focus } from '$store/knowledgeFocus.svelte';
	import KnowledgeAccordion from './KnowledgeAccordion.svelte';

	type Relation = { source: string; type: string; target: string; inferred?: boolean };
	type Row = { before: Relation; after: Relation };
	type Property = { key: string; value: string };
	type NodeData = {
		name: string;
		iri: string;
		description: string;
		definition: string;
		aliases: string[];
		properties: Record<string, string>;
		relations: Relation[];
	};
	type Tab = 'relations' | 'iri' | 'metadata';

	let panelOpen = $state(false);
	// The knowledge base is chosen once, in the picker above the panels.
	const label = $derived(focus.label);
	let names = $state<string[]>([]);
	let relationTypes = $state<string[]>([]);
	let entityTypes = $state<string[]>([]);
	let query = $state('');
	let creating = $state(false);
	let newName = $state('');
	let newType = $state('');
	let renaming = $state(false);
	let renameTo = $state('');
	let selected = $state('');
	let node = $state<NodeData | null>(null);
	let tab = $state<Tab>('relations');
	let busy = $state(false);
	let message = $state('');
	let failed = $state(false);

	// Editable copies of the loaded node
	let rows = $state<Row[]>([]);
	let draft = $state<Relation>({ source: '', type: '', target: '' });
	let iri = $state('');
	let description = $state('');
	let definition = $state('');
	let aliases = $state('');
	let properties = $state<Property[]>([]);

	let relationIdeas = $state<(Relation & { reason: string })[] | null>(null);
	let iriIdeas = $state<{ iri: string; label: string; description: string }[] | null>(null);
	let metadataIdeas = $state<{
		description: string;
		definition: string;
		aliases: string[];
		properties: (Property & { reason: string })[];
	} | null>(null);

	let request = 0;

	const matches = $derived(
		names.filter((n) => n.toLowerCase().includes(query.trim().toLowerCase())).slice(0, 100)
	);
	// The entity picked elsewhere (graph, tree) stays visible even if the search would hide it.
	const shown = $derived(
		selected && names.includes(selected) && !matches.includes(selected)
			? [selected, ...matches]
			: matches
	);

	function report(text: string, isError = false) {
		message = text;
		failed = isError;
	}

	// handleFetch() resolves to { error } for a rejected request and to undefined when offline.
	function problem(res: { error?: string } | undefined) {
		if (!res) return 'The backend did not answer.';
		return res.error ?? '';
	}

	// The picker switched the knowledge base: load its entities.
	$effect(() => {
		if (focus.label) untrack(() => loadGraph());
	});

	// Another panel selected (or cleared) a node.
	$effect(() => {
		const wanted = focus.node;
		if (wanted === selected) return;
		if (!wanted) {
			selected = '';
			node = null;
			return;
		}
		if (names.includes(wanted)) untrack(() => open(wanted));
		else if (names.length > 0) {
			selected = '';
			node = null;
		}
	});

	// Node labels that are entity types: not the builder's, and not the knowledge base's own label.
	const isTypeLabel = (l: string) =>
		!['Chunk', 'Section', 'KGNode'].includes(l) && l !== label.replace(/[^a-zA-Z0-9]/g, '_');

	async function loadGraph(keepSelection = false) {
		const current = label;
		if (!current) return;
		const res = await KnowledgeAPIService.knowledgeGraph(current);
		if (current !== label) return;
		if (!Array.isArray(res?.nodes)) return report('Could not load the graph.', true);
		// One entry per name: the graph can hold several nodes with the same name.
		names = [
			...new Set<string>(
				res.nodes
					.filter(
						(n: { labels?: string[] }) => !n.labels?.some((l) => l === 'Chunk' || l === 'Section')
					)
					.map((n: { id: string }) => n.id)
			)
		].sort();
		entityTypes = [
			...new Set<string>(
				res.nodes.flatMap((n: { labels?: string[] }) => n.labels ?? []).filter(isTypeLabel)
			)
		].sort();
		relationTypes = [...new Set<string>(res.edges.map((e: { type: string }) => e.type))]
			.filter((t) => t !== 'HAS_CHUNK')
			.sort();
		if (!keepSelection) {
			selected = '';
			node = null;
			query = '';
		}
	}

	function clearIdeas() {
		relationIdeas = null;
		iriIdeas = null;
		metadataIdeas = null;
	}

	async function open(name: string) {
		selected = name;
		renaming = false;
		focus.setNode(name);
		report('');
		clearIdeas();
		node = null;
		await reload();
	}

	async function reload() {
		const current = ++request;
		const res = await KnowledgeAPIService.editorNode(label, selected);
		if (current !== request) return;
		if (problem(res)) return report(problem(res), true);
		node = res as NodeData;
		rows = node.relations.map((r) => ({ before: r, after: { ...r } }));
		draft = { source: node.name, type: '', target: '' };
		iri = node.iri;
		description = node.description;
		definition = node.definition;
		aliases = node.aliases.join('; ');
		properties = Object.entries(node.properties).map(([key, value]) => ({ key, value }));
	}

	// Runs one change, then shows the stored state again.
	async function change(
		action: () => Promise<{ error?: string } | undefined>,
		success: string
	): Promise<boolean> {
		busy = true;
		report('');
		const res = await action();
		const error = problem(res);
		if (error) report(error, true);
		else {
			await loadGraph(true);
			await reload();
			report(success);
		}
		busy = false;
		return !error;
	}

	async function createEntity() {
		const name = newName.trim().replace(/\s+/g, ' ');
		if (!name) return;
		const res = await entityChange(
			() => KnowledgeAPIService.editorCreateEntity(label, name, newType),
			`Created "${name}".`
		);
		if (res) {
			creating = false;
			newName = '';
			newType = '';
			query = '';
			await open(name);
		}
	}

	async function renameEntity() {
		const to = renameTo.trim().replace(/\s+/g, ' ');
		if (!to || to === selected) return (renaming = false);
		const res = await entityChange(
			() => KnowledgeAPIService.editorRenameEntity(label, selected, to),
			`Renamed to "${to}".`
		);
		if (res) {
			renaming = false;
			await open(to);
		}
	}

	// Creating or renaming: shows the server's error, or a warning when search embedding failed.
	async function entityChange(
		action: () => Promise<{ error?: string; embedded?: boolean } | undefined>,
		success: string
	) {
		busy = true;
		report('');
		const res = await action();
		const error = problem(res);
		if (error) report(error, true);
		else {
			await loadGraph(true);
			report(
				res?.embedded === false ? `${success} Its name could not be embedded for search.` : success
			);
		}
		busy = false;
		return !error;
	}

	const isChanged = (row: Row) =>
		row.before.source !== row.after.source ||
		row.before.type !== row.after.type ||
		row.before.target !== row.after.target;

	function reverse(relation: Relation) {
		[relation.source, relation.target] = [relation.target, relation.source];
	}

	const saveRelation = (row: Row) =>
		change(
			() => KnowledgeAPIService.editorUpdateRelation(label, row.before, row.after),
			'Relation saved.'
		);

	function deleteRelation(r: Relation) {
		if (!confirm(`Delete "${r.source} ${r.type} ${r.target}"?`)) return;
		change(() => KnowledgeAPIService.editorDeleteRelation(label, r), 'Relation deleted.');
	}

	const addRelation = (r: Relation) =>
		change(() => KnowledgeAPIService.editorAddRelation(label, r), 'Relation added.');

	async function acceptRelation(idea: Relation & { reason: string }) {
		const rest = relationIdeas?.filter((i) => i !== idea) ?? null;
		if (await addRelation(idea)) relationIdeas = rest;
	}

	const saveIri = () =>
		change(
			() => KnowledgeAPIService.editorSetIri(label, selected, iri),
			iri.trim() ? 'IRI saved. Chat answers will take it into account.' : 'IRI removed.'
		);

	function saveMetadata() {
		if (!node) return;
		const set: Record<string, string> = {};
		for (const p of properties) {
			const key = p.key.trim();
			if (key && node.properties[key] !== p.value) set[key] = p.value;
		}
		const kept = new Set(properties.map((p) => p.key.trim()));
		const remove = Object.keys(node.properties).filter((key) => !kept.has(key));
		change(
			() =>
				KnowledgeAPIService.editorSetMetadata(label, {
					name: selected,
					description,
					definition,
					aliases: aliases.split(';'),
					set,
					remove
				}),
			'Metadata saved.'
		);
	}

	async function suggest() {
		const current = request;
		const kind = tab;
		busy = true;
		report('Looking for suggestions…');
		const res = await KnowledgeAPIService.editorSuggest(label, kind, selected);
		busy = false;
		if (current !== request) return;
		if (problem(res)) return report(problem(res), true);
		report('');
		if (kind === 'relations') relationIdeas = res.suggestions;
		else if (kind === 'iri') iriIdeas = res.suggestions;
		else metadataIdeas = res;
	}

	function addAlias(alias: string) {
		const list = aliases
			.split(';')
			.map((a) => a.trim())
			.filter(Boolean);
		if (!list.includes(alias)) aliases = [...list, alias].join('; ');
	}

	function useProperty(idea: Property) {
		const existing = properties.find((p) => p.key === idea.key);
		if (existing) existing.value = idea.value;
		else properties.push({ key: idea.key, value: idea.value });
	}

	// Keeps the selected entity in view inside the list, without scrolling the page.
	function reveal(el: HTMLElement, active: boolean) {
		const go = (isActive: boolean) => {
			const list = el.closest('ul');
			if (!isActive || !list) return;
			const box = list.getBoundingClientRect();
			const row = el.getBoundingClientRect();
			if (row.top < box.top) list.scrollTop -= box.top - row.top;
			else if (row.bottom > box.bottom) list.scrollTop += row.bottom - box.bottom;
		};
		go(active);
		return { update: go };
	}

	const field = 'rounded-md border border-zinc-300 px-2 py-1.5 text-xs';
	const primary =
		'rounded-md bg-zinc-800 px-3 py-1.5 text-xs text-white hover:bg-zinc-700 disabled:opacity-40';
	const secondary =
		'rounded-md border border-zinc-300 px-2.5 py-1 text-xs text-zinc-700 hover:bg-zinc-100 disabled:opacity-40';
</script>

<KnowledgeAccordion title="Knowledge Graph Editor" bind:open={panelOpen}>
	<div class="mb-4 flex flex-wrap items-center gap-2">
		{#if message}
			<span role={failed ? 'alert' : 'status'} class={failed ? 'text-red-600' : 'text-zinc-500'}>
				{message}
			</span>
		{/if}
		<div
			class="ml-auto flex overflow-hidden rounded-md border border-zinc-300 text-[11px]"
			role="tablist"
		>
			{#each [{ value: 'relations', label: 'Relations' }, { value: 'iri', label: 'IRI' }, { value: 'metadata', label: 'Metadata' }] as const as t (t.value)}
				<button
					role="tab"
					aria-selected={tab === t.value}
					onclick={() => (tab = t.value)}
					class="border-r border-zinc-300 px-3 py-1.5 transition-colors last:border-r-0"
					class:bg-zinc-800={tab === t.value}
					class:text-white={tab === t.value}
					class:text-zinc-500={tab !== t.value}
				>
					{t.label}
				</button>
			{/each}
		</div>
	</div>

	<div class="grid gap-4 md:grid-cols-[220px_1fr]">
		<div class="flex flex-col gap-2">
			<input
				type="search"
				class={field}
				placeholder="Search entities"
				aria-label="Search entities"
				bind:value={query}
			/>
			{#if creating}
				<form
					class="flex flex-col gap-1.5 rounded-md border border-zinc-200 p-2"
					onsubmit={(e) => {
						e.preventDefault();
						createEntity();
					}}
				>
					<input
						class={field}
						placeholder="Name"
						aria-label="New entity name"
						maxlength="200"
						bind:value={newName}
					/>
					<input
						class={field}
						placeholder="Type (optional)"
						aria-label="New entity type"
						list="editor-entity-types"
						bind:value={newType}
					/>
					<datalist id="editor-entity-types">
						{#each entityTypes as t (t)}
							<option value={t}></option>
						{/each}
					</datalist>
					<div class="flex gap-2">
						<button type="submit" class={primary} disabled={busy || !newName.trim()}>Create</button>
						<button type="button" class={secondary} onclick={() => (creating = false)}>
							Cancel
						</button>
					</div>
				</form>
			{:else}
				<button class={secondary} disabled={busy || !label} onclick={() => (creating = true)}>
					+ New entity
				</button>
			{/if}
			<ul class="max-h-96 overflow-y-auto rounded-md border border-zinc-200">
				{#each shown as name (name)}
					<li>
						<button
							use:reveal={name === selected}
							class="w-full px-3 py-1.5 text-left hover:bg-zinc-100 disabled:opacity-40"
							class:bg-zinc-200={name === selected}
							disabled={busy}
							onclick={() => open(name)}>{name}</button
						>
					</li>
				{:else}
					<li class="px-3 py-2 text-zinc-400">No entities.</li>
				{/each}
			</ul>
		</div>

		<div class="min-w-0">
			{#if !node}
				<p class="text-zinc-400">{selected ? 'Loading…' : 'Pick an entity to edit.'}</p>
			{:else}
				<div class="mb-3 flex items-center justify-between gap-2">
					{#if renaming}
						<form
							class="flex min-w-0 flex-1 gap-2"
							onsubmit={(e) => {
								e.preventDefault();
								renameEntity();
							}}
						>
							<input
								class="{field} min-w-0 flex-1"
								aria-label="New name"
								maxlength="200"
								bind:value={renameTo}
							/>
							<button type="submit" class={primary} disabled={busy || !renameTo.trim()}>
								Save
							</button>
							<button type="button" class={secondary} onclick={() => (renaming = false)}>
								Cancel
							</button>
						</form>
					{:else}
						<div class="flex min-w-0 items-center gap-2">
							<h3 class="truncate text-sm font-semibold text-zinc-800">{node.name}</h3>
							<button
								class={secondary}
								disabled={busy}
								onclick={() => {
									renameTo = node?.name ?? '';
									renaming = true;
								}}>Rename</button
							>
						</div>
						<button class={secondary} disabled={busy} onclick={suggest}>✨ Suggest</button>
					{/if}
				</div>

				{#if tab === 'relations'}
					<datalist id="editor-types">
						{#each relationTypes as type (type)}
							<option value={type}></option>
						{/each}
					</datalist>

					{#snippet relationFields(r: Relation)}
						<select class="{field} max-w-48" aria-label="From" bind:value={r.source}>
							{#each names as n (n)}
								<option value={n}>{n}</option>
							{/each}
						</select>
						<input
							class="{field} w-44"
							list="editor-types"
							aria-label="Relation type"
							placeholder="RELATION_TYPE"
							bind:value={r.type}
						/>
						<select class="{field} max-w-48" aria-label="To" bind:value={r.target}>
							<option value="" disabled>Choose an entity</option>
							{#each names as n (n)}
								<option value={n}>{n}</option>
							{/each}
						</select>
						<button class={secondary} title="Swap direction" onclick={() => reverse(r)}>⇄</button>
					{/snippet}

					<ul class="flex flex-col gap-2">
						{#each rows as row (`${row.before.source}|${row.before.type}|${row.before.target}`)}
							<li class="flex flex-wrap items-center gap-2">
								{@render relationFields(row.after)}
								<button
									class={primary}
									disabled={busy || !isChanged(row) || !row.after.type.trim()}
									onclick={() => saveRelation(row)}>Save</button
								>
								<button class={secondary} disabled={busy} onclick={() => deleteRelation(row.before)}
									>Delete</button
								>
								{#if row.before.inferred}
									<span class="text-zinc-400">inferred</span>
								{/if}
							</li>
						{:else}
							<li class="text-zinc-400">No relations yet.</li>
						{/each}
					</ul>

					<p class="mt-4 mb-1 font-semibold text-zinc-500">Add a relation</p>
					<div class="flex flex-wrap items-center gap-2">
						{@render relationFields(draft)}
						<button
							class={primary}
							disabled={busy || !draft.type.trim() || !draft.source || !draft.target}
							onclick={() => addRelation({ ...draft })}>Add</button
						>
					</div>

					{#if relationIdeas}
						<p class="mt-4 mb-1 font-semibold text-zinc-500">Suggestions</p>
						<ul class="flex flex-col gap-1">
							{#each relationIdeas as idea (idea)}
								<li class="flex items-start gap-2 rounded-md bg-zinc-50 px-3 py-2">
									<div class="flex-1">
										<span class="font-medium">{idea.source} · {idea.type} · {idea.target}</span>
										<p class="text-zinc-500">{idea.reason}</p>
									</div>
									<button class={secondary} disabled={busy} onclick={() => acceptRelation(idea)}
										>Add</button
									>
								</li>
							{:else}
								<li class="text-zinc-400">No new relations to suggest.</li>
							{/each}
						</ul>
					{/if}
				{:else if tab === 'iri'}
					<p class="mb-2 text-zinc-500">
						The identifier of this entity. The chat model reads it: it settles which sense of a name
						is meant, and entities with the same IRI are treated as one thing.
					</p>
					<div class="flex flex-wrap items-center gap-2">
						<input
							class="{field} min-w-64 flex-1"
							aria-label="IRI"
							placeholder="https://…"
							bind:value={iri}
						/>
						<button class={primary} disabled={busy || iri === node.iri} onclick={saveIri}
							>Save</button
						>
					</div>

					{#if iriIdeas}
						<p class="mt-4 mb-1 font-semibold text-zinc-500">Suggestions from Wikidata</p>
						<ul class="flex flex-col gap-1">
							{#each iriIdeas as idea (idea.iri)}
								<li class="flex items-start gap-2 rounded-md bg-zinc-50 px-3 py-2">
									<div class="min-w-0 flex-1">
										<span class="font-medium">{idea.label}</span>
										<span class="text-zinc-500">— {idea.description || 'no description'}</span>
										<p class="truncate text-zinc-400">{idea.iri}</p>
									</div>
									<button class={secondary} onclick={() => (iri = idea.iri)}>Use</button>
								</li>
							{:else}
								<li class="text-zinc-400">Wikidata has no entry with this name.</li>
							{/each}
						</ul>
					{/if}
				{:else}
					<div class="flex flex-col gap-2">
						<label class="flex flex-col gap-1 text-zinc-500">
							Description
							<textarea class="{field} text-zinc-900" rows="2" bind:value={description}></textarea>
						</label>
						<label class="flex flex-col gap-1 text-zinc-500">
							Definition
							<textarea class="{field} text-zinc-900" rows="2" bind:value={definition}></textarea>
						</label>
						<label class="flex flex-col gap-1 text-zinc-500">
							Aliases, separated by ;
							<input class="{field} text-zinc-900" bind:value={aliases} />
						</label>

						<p class="mt-2 text-zinc-500">Properties</p>
						{#each properties as property, i (i)}
							<div class="flex gap-2">
								<input class="{field} w-40" aria-label="Property name" bind:value={property.key} />
								<input
									class="{field} flex-1"
									aria-label="Property value"
									bind:value={property.value}
								/>
								<button class={secondary} onclick={() => properties.splice(i, 1)}>Remove</button>
							</div>
						{/each}
						<div class="flex gap-2">
							<button class={secondary} onclick={() => properties.push({ key: '', value: '' })}
								>+ Add property</button
							>
							<button class={primary} disabled={busy} onclick={saveMetadata}>Save metadata</button>
						</div>
					</div>

					{#if metadataIdeas}
						<p class="mt-4 mb-1 font-semibold text-zinc-500">
							Suggestions (use them, then save to keep them)
						</p>
						<ul class="flex flex-col gap-1">
							{#if metadataIdeas.description}
								<li class="flex items-start gap-2 rounded-md bg-zinc-50 px-3 py-2">
									<span class="flex-1"><b>Description:</b> {metadataIdeas.description}</span>
									<button
										class={secondary}
										onclick={() => (description = metadataIdeas?.description ?? '')}>Use</button
									>
								</li>
							{/if}
							{#if metadataIdeas.definition}
								<li class="flex items-start gap-2 rounded-md bg-zinc-50 px-3 py-2">
									<span class="flex-1"><b>Definition:</b> {metadataIdeas.definition}</span>
									<button
										class={secondary}
										onclick={() => (definition = metadataIdeas?.definition ?? '')}>Use</button
									>
								</li>
							{/if}
							{#each metadataIdeas.aliases as alias (alias)}
								<li class="flex items-start gap-2 rounded-md bg-zinc-50 px-3 py-2">
									<span class="flex-1"><b>Alias:</b> {alias}</span>
									<button class={secondary} onclick={() => addAlias(alias)}>Use</button>
								</li>
							{/each}
							{#each metadataIdeas.properties as idea (idea)}
								<li class="flex items-start gap-2 rounded-md bg-zinc-50 px-3 py-2">
									<div class="flex-1">
										<b>{idea.key}:</b>
										{idea.value}
										<p class="text-zinc-500">{idea.reason}</p>
									</div>
									<button class={secondary} onclick={() => useProperty(idea)}>Use</button>
								</li>
							{/each}
						</ul>
					{/if}
				{/if}
			{/if}
		</div>
	</div>
</KnowledgeAccordion>
