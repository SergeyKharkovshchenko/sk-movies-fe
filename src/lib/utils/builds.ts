// Types and helpers for the knowledge-base build monitor (the kg_build table on the backend).

export type BuildStatus =
	| 'PREPARING'
	| 'EXTRACTING'
	| 'FINALIZING'
	| 'DONE'
	| 'DONE_WITH_ERRORS'
	| 'FAILED';

export interface KgBuild {
	id: string;
	label: string;
	status: BuildStatus;
	totalChunks: number;
	doneChunks: number;
	failedChunks: number;
	pendingChunks: number;
	percent: number;
	acceptedTriples: number;
	rejectedTriples: number;
	error: string | null;
	createdAt: string;
	updatedAt: string;
	finishedAt: string | null;
}

export interface FailedChunk {
	section: string;
	chunk: number;
	attempts: number;
	error: string | null;
}

export type KgBuildDetail = KgBuild & { failedChunkList: FailedChunk[] };

const ACTIVE: BuildStatus[] = ['PREPARING', 'EXTRACTING', 'FINALIZING'];

/** Minutes without any update after which an active build is flagged as possibly stuck. */
export const STUCK_AFTER_MINUTES = 5;

export const STATUS_LABEL: Record<BuildStatus, string> = {
	PREPARING: 'Preparing',
	EXTRACTING: 'Extracting',
	FINALIZING: 'Finalizing',
	DONE: 'Done',
	DONE_WITH_ERRORS: 'Done with errors',
	FAILED: 'Failed'
};

export const STATUS_CLASS: Record<BuildStatus, string> = {
	PREPARING: 'bg-sky-100 text-sky-700',
	EXTRACTING: 'bg-sky-100 text-sky-700',
	FINALIZING: 'bg-sky-100 text-sky-700',
	DONE: 'bg-emerald-100 text-emerald-700',
	DONE_WITH_ERRORS: 'bg-amber-100 text-amber-800',
	FAILED: 'bg-red-100 text-red-700'
};

export const isActiveBuild = (b: Pick<KgBuild, 'status'>) => ACTIVE.includes(b.status);

/** Share of chunks that are finished well and finished badly, as percentages of the total. */
export function barParts(
	b: Pick<KgBuild, 'status' | 'totalChunks' | 'doneChunks' | 'failedChunks'>
) {
	if (b.totalChunks <= 0) return { done: b.status === 'DONE' ? 100 : 0, failed: 0 };
	const pct = (n: number) => Math.min(100, Math.max(0, (n * 100) / b.totalChunks));
	return { done: pct(b.doneChunks), failed: pct(b.failedChunks) };
}

/** Whether "Resume" makes sense: the build is moving or stuck, not finished. */
export const canResume = (b: Pick<KgBuild, 'status'>) =>
	b.status === 'EXTRACTING' || b.status === 'FINALIZING';

/** Failed chunks can get a fresh set of tries only once the build has finished with errors. */
export const canRetryFailed = (b: Pick<KgBuild, 'status' | 'failedChunks'>) =>
	b.status === 'DONE_WITH_ERRORS' && b.failedChunks > 0;

/** A hint when an active build has not been updated for a while; null otherwise. */
export function stuckHint(
	b: Pick<KgBuild, 'status' | 'updatedAt'>,
	now = Date.now()
): string | null {
	if (!isActiveBuild(b)) return null;
	const minutes = Math.floor((now - new Date(b.updatedAt).getTime()) / 60_000);
	if (!Number.isFinite(minutes) || minutes < STUCK_AFTER_MINUTES) return null;
	return `No progress for ${minutes} min. Try Resume.`;
}

export function chunkSummary(b: Pick<KgBuild, 'totalChunks' | 'doneChunks' | 'failedChunks'>) {
	if (b.totalChunks <= 0) return 'no text chunks';
	const failed = b.failedChunks > 0 ? `, ${b.failedChunks} failed` : '';
	return `${b.doneChunks}/${b.totalChunks} chunks${failed}`;
}
