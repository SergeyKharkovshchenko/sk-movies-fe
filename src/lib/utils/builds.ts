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
	/** csv: imported without the LLM, so there are no chunks. null for builds from before this field. */
	sourceKind: 'csv' | 'text' | null;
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

export function chunkSummary(
	b: Pick<KgBuild, 'status' | 'totalChunks' | 'doneChunks' | 'failedChunks'> &
		Partial<Pick<KgBuild, 'sourceKind'>>
) {
	// The chunk count is only known once preparation has finished.
	if (b.status === 'PREPARING') return 'preparing…';
	if (b.totalChunks <= 0) {
		return b.sourceKind === 'csv' ? 'CSV import, no extraction needed' : 'no text to extract';
	}
	const failed = b.failedChunks > 0 ? `, ${b.failedChunks} failed` : '';
	return `${b.doneChunks}/${b.totalChunks} chunks${failed}`;
}

/**
 * handleFetch returns the parsed body whatever the HTTP status, so an error arrives as a normal value.
 * A Spring error body looks like { timestamp, status: 405, error: "Method Not Allowed", path }.
 * Returns a readable message for such a body, or null when the reply is not an error.
 */
export function responseError(res: unknown): string | null {
	if (res === null || typeof res !== 'object' || Array.isArray(res)) return null;
	const r = res as Record<string, unknown>;
	if (typeof r.status !== 'number' || r.status < 400) return null;
	const reason = typeof r.error === 'string' ? r.error : '';
	const text = `HTTP ${r.status}${reason ? ` ${reason}` : ''}`;
	return r.status === 404 || r.status === 405
		? `${text}. The backend probably does not have the build monitor yet.`
		: text;
}

export const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

// ── One row per queue message ───────────────────────────────────────────────

/** A chunk of a build: one message on the extract queue. */
export interface BuildMessage {
	section: string;
	sectionIndex: number;
	chunk: number;
	status: 'PENDING' | 'DONE' | 'FAILED';
	attempts: number;
	maxAttempts: number;
	accepted: number;
	rejected: number;
	error: string | null;
	updatedAt: string;
}

export interface MessageView {
	label: string;
	className: string;
}

const GREY = 'bg-zinc-100 text-zinc-600';
const BLUE = 'bg-sky-100 text-sky-700';

/** Status of one chunk message. A pending chunk that was already tried is waiting for, or in, a retry. */
export function messageView(
	m: Pick<BuildMessage, 'status' | 'attempts' | 'maxAttempts'>
): MessageView {
	if (m.status === 'DONE') return { label: 'Done', className: STATUS_CLASS.DONE };
	if (m.status === 'FAILED') return { label: 'Failed', className: STATUS_CLASS.FAILED };
	if (m.attempts > 0) {
		return {
			label: `Retry ${m.attempts}/${m.maxAttempts}`,
			className: STATUS_CLASS.DONE_WITH_ERRORS
		};
	}
	return { label: 'Queued', className: GREY };
}

/**
 * The finalize message (embed, reconcile, publish) is sent when the last chunk finishes, so its status
 * follows the build: waiting until then, running while FINALIZING, then done or failed.
 */
export function finalizeView(
	b: Pick<KgBuild, 'status' | 'doneChunks' | 'failedChunks' | 'totalChunks'>
): MessageView {
	switch (b.status) {
		case 'FINALIZING':
			return { label: 'Running', className: BLUE };
		case 'DONE':
		case 'DONE_WITH_ERRORS':
			return { label: 'Done', className: STATUS_CLASS.DONE };
		case 'FAILED':
			return b.totalChunks > 0 && b.doneChunks + b.failedChunks >= b.totalChunks
				? { label: 'Failed', className: STATUS_CLASS.FAILED }
				: { label: 'Not sent', className: GREY };
		default:
			return { label: 'Waiting', className: GREY };
	}
}

/** "8 done, 1 retrying, 2 queued, 1 failed", leaving out the zeros. */
export function messageCounts(list: Pick<BuildMessage, 'status' | 'attempts'>[]): string {
	const n = {
		done: list.filter((m) => m.status === 'DONE').length,
		retrying: list.filter((m) => m.status === 'PENDING' && m.attempts > 0).length,
		queued: list.filter((m) => m.status === 'PENDING' && m.attempts === 0).length,
		failed: list.filter((m) => m.status === 'FAILED').length
	};
	const parts = (Object.keys(n) as (keyof typeof n)[])
		.filter((k) => n[k] > 0)
		.map((k) => `${n[k]} ${k}`);
	return parts.length > 0 ? parts.join(', ') : 'none';
}
