import { describe, expect, it } from 'vitest';
import {
	barParts,
	canResume,
	canRetryFailed,
	chunkSummary,
	finalizeView,
	messageCounts,
	messageView,
	isActiveBuild,
	responseError,
	stuckHint,
	type BuildStatus
} from './builds';

const counts = (status: BuildStatus, total: number, done: number, failed: number) => ({
	status,
	totalChunks: total,
	doneChunks: done,
	failedChunks: failed
});

describe('barParts', () => {
	it('splits the total into done and failed shares', () => {
		expect(barParts(counts('EXTRACTING', 40, 20, 10))).toEqual({ done: 50, failed: 25 });
	});

	it('is empty while nothing is known and full for a finished build without chunks', () => {
		expect(barParts(counts('PREPARING', 0, 0, 0))).toEqual({ done: 0, failed: 0 });
		expect(barParts(counts('DONE', 0, 0, 0))).toEqual({ done: 100, failed: 0 });
	});

	it('never goes past 100', () => {
		expect(barParts(counts('EXTRACTING', 2, 5, 0)).done).toBe(100);
	});
});

describe('actions', () => {
	it('resume is for builds that are still running', () => {
		expect(canResume({ status: 'EXTRACTING' })).toBe(true);
		expect(canResume({ status: 'FINALIZING' })).toBe(true);
		expect(canResume({ status: 'PREPARING' })).toBe(false);
		expect(canResume({ status: 'DONE' })).toBe(false);
	});

	it('retry failed needs a finished build with failed chunks', () => {
		expect(canRetryFailed({ status: 'DONE_WITH_ERRORS', failedChunks: 2 })).toBe(true);
		expect(canRetryFailed({ status: 'DONE_WITH_ERRORS', failedChunks: 0 })).toBe(false);
		expect(canRetryFailed({ status: 'FAILED', failedChunks: 2 })).toBe(false);
	});

	it('knows which statuses are active', () => {
		expect(isActiveBuild({ status: 'EXTRACTING' })).toBe(true);
		expect(isActiveBuild({ status: 'DONE_WITH_ERRORS' })).toBe(false);
	});
});

describe('stuckHint', () => {
	const now = new Date('2026-12-22T12:00:00Z').getTime();

	it('flags an active build that has not moved for a while', () => {
		expect(stuckHint({ status: 'EXTRACTING', updatedAt: '2026-12-22T11:50:00Z' }, now)).toBe(
			'No progress for 10 min. Try Resume.'
		);
	});

	it('stays quiet for a recent update or a finished build', () => {
		expect(stuckHint({ status: 'EXTRACTING', updatedAt: '2026-12-22T11:58:00Z' }, now)).toBeNull();
		expect(stuckHint({ status: 'DONE', updatedAt: '2026-12-22T10:00:00Z' }, now)).toBeNull();
	});
});

describe('chunkSummary', () => {
	const b = (
		status: BuildStatus,
		total: number,
		done = 0,
		failed = 0,
		sourceKind: 'csv' | 'text' | null = 'text'
	) => ({ status, totalChunks: total, doneChunks: done, failedChunks: failed, sourceKind });

	it('shows done, total and failed', () => {
		expect(chunkSummary(b('EXTRACTING', 40, 38, 2))).toBe('38/40 chunks, 2 failed');
		expect(chunkSummary(b('DONE', 40, 40))).toBe('40/40 chunks');
	});

	it('says preparing until the chunks are known', () => {
		expect(chunkSummary(b('PREPARING', 0))).toBe('preparing…');
	});

	it('explains a build without chunks', () => {
		expect(chunkSummary(b('DONE', 0, 0, 0, 'csv'))).toBe('CSV import, no extraction needed');
		expect(chunkSummary(b('DONE', 0, 0, 0, 'text'))).toBe('no text to extract');
		expect(chunkSummary(b('DONE', 0, 0, 0, null))).toBe('no text to extract');
	});
});

describe('responseError', () => {
	it('turns a Spring error body into a message', () => {
		expect(
			responseError({
				timestamp: 'x',
				status: 405,
				error: 'Method Not Allowed',
				path: '/knowledge/builds'
			})
		).toBe(
			'HTTP 405 Method Not Allowed. The backend probably does not have the build monitor yet.'
		);
		expect(responseError({ status: 500, error: 'Internal Server Error' })).toBe(
			'HTTP 500 Internal Server Error'
		);
	});

	it('does not mistake a build or a list for an error', () => {
		expect(responseError([])).toBeNull();
		expect(responseError({ id: 'b1', status: 'FAILED', error: 'boom' })).toBeNull();
		expect(responseError({ id: 'b1', message: 'Done.' })).toBeNull();
		expect(responseError(undefined)).toBeNull();
	});
});

describe('messageView', () => {
	const m = (status: 'PENDING' | 'DONE' | 'FAILED', attempts: number) => ({
		status,
		attempts,
		maxAttempts: 3
	});

	it('names the state of one chunk message', () => {
		expect(messageView(m('PENDING', 0)).label).toBe('Queued');
		expect(messageView(m('PENDING', 2)).label).toBe('Retry 2/3');
		expect(messageView(m('DONE', 1)).label).toBe('Done');
		expect(messageView(m('FAILED', 3)).label).toBe('Failed');
	});
});

describe('finalizeView', () => {
	const b = (status: BuildStatus, total = 4, done = 4, failed = 0) => ({
		status,
		totalChunks: total,
		doneChunks: done,
		failedChunks: failed
	});

	it('follows the build', () => {
		expect(finalizeView(b('EXTRACTING', 4, 2)).label).toBe('Waiting');
		expect(finalizeView(b('FINALIZING')).label).toBe('Running');
		expect(finalizeView(b('DONE')).label).toBe('Done');
		expect(finalizeView(b('DONE_WITH_ERRORS', 4, 3, 1)).label).toBe('Done');
	});

	it('tells a failed finalize from a build that failed before it was sent', () => {
		expect(finalizeView(b('FAILED', 4, 4, 0)).label).toBe('Failed');
		expect(finalizeView(b('FAILED', 0, 0, 0)).label).toBe('Not sent');
		expect(finalizeView(b('FAILED', 4, 1, 0)).label).toBe('Not sent');
	});
});

describe('messageCounts', () => {
	it('counts by state and leaves out the zeros', () => {
		expect(
			messageCounts([
				{ status: 'DONE', attempts: 1 },
				{ status: 'DONE', attempts: 1 },
				{ status: 'PENDING', attempts: 2 },
				{ status: 'PENDING', attempts: 0 },
				{ status: 'FAILED', attempts: 3 }
			])
		).toBe('2 done, 1 retrying, 1 queued, 1 failed');
		expect(messageCounts([])).toBe('none');
	});
});
