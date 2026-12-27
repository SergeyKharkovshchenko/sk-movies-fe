<script lang="ts" generics="T extends RowData">
	import { createTable, FlexRender, type RowData } from '@tanstack/svelte-table';
	import type { Snippet } from 'svelte';
	import { dataTableFeatures, type DataTableColumn } from './dataTableFeatures';

	type CellArgs = { columnId: string; value: unknown; row: T; index: number };

	interface Props {
		data: T[];
		columns: DataTableColumn<T>[];
		getRowId: (row: T) => string;
		/** Renders a cell. Return nothing visible for columns that should use the default text. */
		cell?: Snippet<[CellArgs]>;
		/** Column ids that `cell` handles; every other column renders its plain value. */
		customColumns?: string[];
		onRowClick?: (row: T) => void;
		selectedRowId?: string | null;
		/** CSS max-height of the scrolling area, e.g. "70vh". */
		maxHeight?: string;
		ariaLabel?: string;
		emptyText?: string;
	}

	let {
		data,
		columns,
		getRowId,
		cell,
		customColumns = [],
		onRowClick,
		selectedRowId = null,
		maxHeight,
		ariaLabel = 'Data table',
		emptyText = 'No data'
	}: Props = $props();

	const table = createTable({
		features: dataTableFeatures,
		get columns() {
			return columns;
		},
		get data() {
			return data;
		},
		getRowId: (row: T) => getRowId(row)
	});

	function ariaSort(sorted: false | 'asc' | 'desc') {
		return sorted === 'asc' ? 'ascending' : sorted === 'desc' ? 'descending' : 'none';
	}
</script>

<div
	class="overflow-auto rounded-md border border-zinc-200"
	style={maxHeight ? `max-height: ${maxHeight}` : undefined}
>
	<table class="w-full text-sm" aria-label={ariaLabel}>
		<thead class="sticky top-0 z-10 bg-zinc-50 text-zinc-700">
			{#each table.getHeaderGroups() as group (group.id)}
				<tr>
					{#each group.headers as header (header.id)}
						{@const sorted = header.column.getIsSorted()}
						<th
							class="border-b border-zinc-200 px-4 py-2 text-left font-semibold"
							aria-sort={header.column.getCanSort() ? ariaSort(sorted) : undefined}
						>
							{#if !header.isPlaceholder}
								{#if header.column.getCanSort()}
									<button
										type="button"
										class="flex items-center gap-1 hover:text-zinc-950"
										onclick={header.column.getToggleSortingHandler()}
									>
										<FlexRender {header} />
										<i
											class="fa-solid text-xs text-zinc-400 {sorted === 'asc'
												? 'fa-arrow-up text-zinc-800'
												: sorted === 'desc'
													? 'fa-arrow-down text-zinc-800'
													: 'fa-sort'}"
											aria-hidden="true"
										></i>
									</button>
								{:else}
									<FlexRender {header} />
								{/if}
							{/if}
						</th>
					{/each}
				</tr>
			{/each}
		</thead>
		<tbody>
			{#each table.getRowModel().rows as row, index (row.id)}
				{@const selected = selectedRowId === row.id}
				<tr
					class="border-b border-zinc-100 last:border-0 {onRowClick
						? 'cursor-pointer'
						: ''} {selected ? 'bg-blue-50' : 'hover:bg-zinc-50'}"
					aria-selected={onRowClick ? selected : undefined}
					tabindex={onRowClick ? 0 : undefined}
					onclick={() => onRowClick?.(row.original)}
					onkeydown={(event) => {
						if (onRowClick && (event.key === 'Enter' || event.key === ' ')) {
							event.preventDefault();
							onRowClick(row.original);
						}
					}}
				>
					{#each row.getAllCells() as c (c.id)}
						<td class="px-4 py-2 align-middle">
							{#if cell && customColumns.includes(c.column.id)}
								{@render cell({
									columnId: c.column.id,
									value: c.getValue(),
									row: row.original,
									index
								})}
							{:else}
								<FlexRender cell={c} />
							{/if}
						</td>
					{/each}
				</tr>
			{:else}
				<tr>
					<td class="px-4 py-6 text-center text-zinc-500" colspan={columns.length}>{emptyText}</td>
				</tr>
			{/each}
		</tbody>
	</table>
</div>
