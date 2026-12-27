import { render, screen, fireEvent } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import DataTable from './DataTable.svelte';
import type { DataTableColumn } from './dataTableFeatures';

type Row = { id: string; name: string; score: number };
const columns: DataTableColumn<Row>[] = [
	{ accessorKey: 'name', header: 'Name', sortFn: 'text' },
	{ accessorKey: 'score', header: 'Score', sortFn: 'basic' }
];
const data: Row[] = [
	{ id: 'a', name: 'Beta', score: 2 },
	{ id: 'b', name: 'Alpha', score: 3 },
	{ id: 'c', name: 'Gamma', score: 1 }
];

function names() {
	return screen
		.getAllByRole('row')
		.slice(1)
		.map((r) => r.querySelector('td')?.textContent?.trim());
}

describe('DataTable', () => {
	it('renders rows and sorts by clicking a header', async () => {
		render(DataTable<Row>, { data, columns, getRowId: (r: Row) => r.id });
		expect(names()).toEqual(['Beta', 'Alpha', 'Gamma']);
		await fireEvent.click(screen.getByRole('button', { name: /name/i }));
		expect(names()).toEqual(['Alpha', 'Beta', 'Gamma']);
		await fireEvent.click(screen.getByRole('button', { name: /name/i }));
		expect(names()).toEqual(['Gamma', 'Beta', 'Alpha']);
	});

	it('calls onRowClick and shows the empty text', async () => {
		const onRowClick = vi.fn();
		const { unmount } = render(DataTable<Row>, {
			data,
			columns,
			getRowId: (r: Row) => r.id,
			onRowClick
		});
		await fireEvent.click(screen.getByText('Alpha'));
		expect(onRowClick).toHaveBeenCalledWith(data[1]);
		unmount();
		render(DataTable<Row>, { data: [], columns, getRowId: (r: Row) => r.id, emptyText: 'Nothing' });
		expect(screen.getByText('Nothing')).toBeTruthy();
	});

	it('follows a change of the columns', async () => {
		const { rerender } = render(DataTable<Row>, { data, columns, getRowId: (r: Row) => r.id });
		expect(screen.queryByText('Extra')).toBeNull();

		await rerender({
			columns: [...columns, { id: 'extra', header: 'Extra', accessorFn: (r: Row) => r.score * 10 }]
		});
		expect(screen.getByText('Extra')).toBeTruthy();
		expect(screen.getByText('30')).toBeTruthy();

		await rerender({ columns });
		expect(screen.queryByText('Extra')).toBeNull();
	});
});
