<script lang="ts">
	import DataTable from '$components/DataTable.svelte';
	import type { DataTableColumn } from '$components/dataTableFeatures';
	import { usersStore, users } from '$store/users';
	import { onMount } from 'svelte';
	import UserPanel from './UserPanel.svelte';

	type UserRow = { userId: string; numberOfReviews: number };

	const columns: DataTableColumn<UserRow>[] = [
		{ accessorKey: 'userId', header: 'User', sortFn: 'text' },
		{ accessorKey: 'numberOfReviews', header: 'Reviews', sortFn: 'basic' }
	];

	let selectedUserId = $state<string | null>(null);
	const rows = $derived<UserRow[]>(Array.isArray($users) ? $users : []);
	const selected = $derived(rows.find((u) => u.userId === selectedUserId) ?? null);

	onMount(() => {
		usersStore.fetchUsers();
	});

	function selectUser(userId: string) {
		selectedUserId = userId;
	}
</script>

<div class="grid gap-4 p-4 {selected ? 'grid-cols-[260px_1fr]' : 'grid-cols-1'}">
	<div class="min-w-0 {selected ? '' : 'max-w-xl'}">
		<DataTable
			data={rows}
			{columns}
			getRowId={(row) => row.userId}
			onRowClick={(row) => selectUser(row.userId)}
			selectedRowId={selectedUserId}
			maxHeight="80vh"
			ariaLabel="Users by number of reviews"
			emptyText="No users loaded."
		/>
	</div>

	{#if selected}
		<UserPanel
			userId={selected.userId}
			numberOfReviews={selected.numberOfReviews}
			onClose={() => (selectedUserId = null)}
			onSelectUser={selectUser}
		/>
	{/if}
</div>
