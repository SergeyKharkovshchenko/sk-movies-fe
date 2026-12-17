<script lang="ts">
	import { onMount } from 'svelte';
	import { KnowledgeAPIService } from '$services/apiService';

	interface GraphEntry {
		node: string;
		relationship: string;
		neighbor: string;
		neighborLabels?: string[];
	}

	interface RetrievalInfo {
		seedNodes?: string[];
		contextTriplets?: number;
		topK?: number;
		neighborLimit?: number;
		maxHops?: number;
		temperature?: number;
		seedPriority?: 'graph' | 'vector';
		text2cypher?: boolean;
	}

	// Text-to-Cypher step (graph/combined modes, when enabled): the read-only query the LLM wrote
	// for the question and what it returned -- the exact computation the answer is based on.
	interface Text2CypherResult {
		cypher?: string | null;
		columns?: string[];
		rows?: Record<string, unknown>[];
		rowCount?: number;
		attempts?: number;
		cached?: boolean;
		error?: string;
	}

	// One Cypher query actually executed against Neo4j while building this answer's context
	// (graph/combined modes only -- empty for pure vector answers).
	interface CypherTraceEntry {
		stage: string;
		query: string;
		params: Record<string, unknown>;
		resultCount: number;
	}

	// One chunk/entity-name entry actually returned by the pgvector similarity search
	// (vector/combined modes only -- empty for pure graph answers). `text` is always the real
	// passage or entity name in plain text, never the embedding vector itself.
	interface VectorChunkEntry {
		sourceType: string;
		name: string;
		text: string;
	}

	// Post-hoc faithfulness check (strict mode only) -- a second, independent LLM call that
	// checks whether every claim in the answer is actually supported by its own context.
	// `grounded` is null (not false) when the check itself failed to run, so the UI can tell
	// "verified clean" apart from "couldn't verify" rather than treating both as fine.
	interface GroundingCheck {
		grounded: boolean | null;
		unsupportedClaims: string[];
		verifiedByQuery?: string[];
		error?: string;
	}

	// One LLM call made while answering this question -- always "answer generation", plus
	// "grounding check" when strict mode ran its post-hoc faithfulness check.
	interface TokenUsageEntry {
		step: string;
		promptTokens: number;
		completionTokens: number;
		totalTokens: number;
	}

	interface Message {
		id: string;
		role: 'user' | 'assistant';
		content: string;
		timestamp: Date;
		error?: boolean;
		model?: string;
		graphContext?: GraphEntry[];
		cypherTrace?: CypherTraceEntry[];
		vectorChunks?: VectorChunkEntry[];
		groundingCheck?: GroundingCheck;
		reasoning?: string;
		sources?: unknown[];
		retrievalInfo?: RetrievalInfo;
		tokenUsage?: TokenUsageEntry[];
		text2cypher?: Text2CypherResult;
		ragMode?: 'combined' | 'vector' | 'graph';
		strict?: boolean;
		temperature?: number;
		seedPriority?: 'graph' | 'vector';
	}

	let {
		initialLabel = 'napoleon',
		stats = null
	}: {
		initialLabel?: string;
		stats?: { nodes?: number; relationships?: number } | null;
	} = $props();

	// KG-vs-vector benchmark over dishes.csv + taxonomy.csv: every answer depends on the ingredient
	// taxonomy (shrimp IS_A shellfish IS_A seafood), which the dish text itself never spells out.
	const FOOD_PROBE_QUESTIONS: { q: string; why: string }[] = [
		{
			q: 'Which cuisine has the most dishes containing gluten?',
			why: 'Expected: Italian (3). Grouping and counting over all dishes.'
		},
		{
			q: 'Which dishes contain tree nuts?',
			why: 'Expected: Baklava, Lamb Korma, Pesto alla Trapanese, Waldorf Salad. The text says almonds, cashews, walnuts and pistachios, never “tree nuts”.'
		},
		{
			q: 'Which dishes are vegetarian?',
			why: 'Expected: 11 dishes. The answer is more dishes than k chunks, and needs negation.'
		},
		{
			q: 'How many dishes contain dairy?',
			why: 'Expected: 10. Counting needs all dishes, and the text never says “dairy”.'
		},
		{
			q: 'Which vegan dishes cost under €10?',
			why: 'Expected: Falafel Wrap, Hummus, Mango Sticky Rice. Negation over animal products, plus a price filter.'
		},
		{
			q: 'Which Thai dishes are safe for a shellfish allergy?',
			why: 'Expected: Green Curry, Mango Sticky Rice. Negation (vector RAG only got this right by luck).'
		},
		{
			q: 'Which dishes contain both dairy and gluten?',
			why: 'Expected: Baklava, Caesar Salad, Cheeseburger, Margherita Pizza, Pesto alla Trapanese, Tiramisu. Intersection of two categories, 6 answers.'
		},
		{
			q: 'What’s the average price of dishes containing seafood?',
			why: 'Expected: €11.50. Aggregation; fish sauce and anchovies hide two of the four dishes.'
		}
	];

	// Retrieval settings that measured best for a knowledge base's probe questions, offered as a
	// one-click "Use recommended settings". For the food set: the importer's derived
	// *_CATEGORY edges put every category one hop from each dish, so more hops/neighbours only add
	// noise, and the counting/negation questions need Text-to-Cypher to be exact.
	interface RetrievalSettings {
		topK: number;
		neighborLimit: number;
		maxHops: number;
		text2cypher: boolean;
	}
	const FOOD_RECOMMENDED: RetrievalSettings = {
		topK: 10,
		neighborLimit: 30,
		maxHops: 2,
		text2cypher: true
	};
	const RECOMMENDED_SETTINGS_BY_LABEL: Record<string, RetrievalSettings> = {
		food: FOOD_RECOMMENDED,
		'food-2': FOOD_RECOMMENDED,
		'food 2': FOOD_RECOMMENDED
	};

	const PROBE_QUESTIONS_BY_LABEL: Record<string, { q: string; why: string }[]> = {
		food: FOOD_PROBE_QUESTIONS,
		'food-2': FOOD_PROBE_QUESTIONS,
		'food 2': FOOD_PROBE_QUESTIONS,
		napoleon: [
			{
				q: 'Which commanders were enemies of Napoleon at Waterloo, and what forces did they lead?',
				why: 'Requires Wellington/Blücher → COMMANDS → their armies in a single answer.'
			},
			{
				q: 'Who did Wellington ally with, and who commanded those allied forces?',
				why: '2-hop: Wellington → ALLIED_WITH → Blücher → COMMANDS → Prussian Army.'
			},
			{
				q: 'Why did the Seventh Coalition mobilize against Napoleon?',
				why: "Napoleon's Return → LED_TO → Coalition Mobilization → Seventh Coalition."
			},
			{
				q: "What caused Napoleon's abdication?",
				why: "Battle of Waterloo → RESULTED_IN → Napoleon's Abdication — not likely to be in one chunk."
			},
			{
				q: 'Why did Napoleon lose the battle?',
				why: 'Multiple CAUSED/RESULTED_IN paths converging.'
			},
			{
				q: 'What were all the long-term consequences of the Battle of Waterloo?',
				why: 'Graph has RESULTED_IN → End of French Empire, Congress of Vienna, Pax Britannica.'
			},
			{
				q: 'What happened to Napoleon personally after Waterloo?',
				why: 'Abdication → exile → Saint Helena chain.'
			},
			{
				q: 'What key locations were part of the Battle of Waterloo battlefield?',
				why: 'Hougoumont, La Belle Alliance, Mont-Saint-Jean all linked via PART_OF / LOCATED_IN.'
			},
			{
				q: 'How did Hougoumont and La Haye Sainte contribute to the battle outcome?',
				why: 'PART_OF → Battle of Waterloo → RESULTED_IN — no single chunk covers this.'
			},
			{
				q: 'What battles were fought in the days before Waterloo, and what was their outcome?',
				why: 'Battle of Ligny, Quatre Bras → PRECEDED → Battle of Waterloo, then expanding to their results.'
			}
		],
		'munich-trip': [
			{
				q: "Which plan satisfies Anna's easy-trip preference, Tom's vegetarian requirement, the museum opening hours, and the train schedule?",
				why: 'That is much more KG-friendly because it forces the system to combine several facts into one answer.'
			},
			{
				q: 'Which choice works given museum hours, train times, and restaurant closure?',
				why: 'Combines Deutsches Museum → OPEN_ON → Saturday, the train arrival/return times, and Bavarian Bistro → CLOSED_ON → Sunday into one multi-hop answer.'
			}
		],
		'cube-bikes': [
			{
				q: 'Which CUBE bikes are affected by the fork recall?',
				why: 'Transitive 2-hop: recall → AFFECTS → CUBE CSL Race fork → USES_COMPONENT → 5 models across 3 lines. Vector retrieves the recall chunk plus maybe one fork mention; graph returns the complete list.'
			},
			{
				q: 'How many Aim models are there, and what are they?',
				why: 'Aggregation/completeness: 3 models (Aim SL, Aim Race, Aim EX), scattered across separate chunks. Vector tends to guess or decline rather than list all three; graph returns the exact count and full list via IN_SERIES traversal. (Deliberately not the Reaction C:62 model-year trio -- three near-identical names differing only by year are the single hardest case for LLM entity extraction to keep distinct, so results there vary run to run more than this question does.)'
			},
			{
				q: 'Does any Aim model have a carbon frame?',
				why: "Negation/absence: correct answer is no (all 3 Aim models are aluminium). Carbon-frame chunks from same-line siblings (Reaction C:62, Stereo 140) sit close to 'Aim' in embedding space, so vector often blends them into a wrong yes."
			},
			{
				q: 'Will the rear wheel from the Litening Aero take the cassette from the Attain Race?',
				why: "Constraint reasoning through an intermediate standard: Litening Aero's wheelset provides Freehub: Micro Spline, but Attain Race's cassette requires Freehub: HG 11-speed — no. Vector tends to hallucinate a plausible-sounding yes from generic bike-domain priors."
			},
			{
				q: "What line is the Stereo Hybrid 140 in, and what's the difference from the Stereo 140?",
				why: 'Near-duplicate entity confusion: both chunks share most vocabulary (Stereo, 140, 29-inch, disc, 2024). Vector tends to merge specs or answer Mountain Bike for both; graph resolves the two distinct IN_LINE edges (E-Bike vs Mountain Bike) and diffs frame material + motor.'
			}
		],
		nolan: [
			{
				q: 'Which actor appeared in more than one Christopher Nolan movie?',
				why: "2-hop join + count: Director→Movie lives in the Filmography section, Movie→Actor lives in a separate Cast section -- no sentence anywhere states the answer directly. Expected: Christian Bale (The Dark Knight, The Dark Knight Rises). Vector has to retrieve all 5 of Nolan's Cast-section entries and notice the repeat itself; graph walks Nolan -[:DIRECTED]-> movie -[:HAS_ACTOR]-> actor and the repeat falls out of the traversal."
			}
		],
		'insurance-claims': [
			{
				q: 'What is the sum of the four payments for claim 12312701?',
				why: 'Aggregation across 4 separately-stated amounts: 12312701 = $1,000 + $1,100 + $1,200 + $1,300 = $4,600. Vector has to retrieve and correctly sum all 4 line items from one chunk; graph walks the Claim -[:HAS_AMOUNT]-> amount-type edges directly.'
			},
			{
				q: 'What is the total premium Mary has paid on policy 31003000336 across all five of its coverage years?',
				why: 'Aggregation across 5 scattered year-by-year premiums ($15k + $16k + $17k + $18k + $20k = $86,000), one per coverage-year line. A single vector chunk is unlikely to contain all five years together; graph walks Policy -[:HAS_COVERAGE_YEAR]-> each year node and sums.'
			},
			{
				q: 'How many properties does Mary Policy Holder insure, and who sold each policy?',
				why: "Tests whether retrieval correctly resolves that the same agent, Bob Insurance Agent, sold both of Mary's policies rather than assuming two different agents -- a completeness/count check across 2 Policy -[:SOLD_BY]-> Agent edges."
			},
			{
				q: 'Were the underwriting assessments for both of Mary’s policies performed by the same person, and did both pass?',
				why: "Disambiguation trap: two separate assessments (Nov-Dec 2014 and May 2019), same underwriter (Alice Under Writer), same 'OK' result -- easy for vector to conflate into a single assessment if it doesn't keep the two Policy -[:ASSESSED_BY]-> Assessment edges distinct."
			},
			{
				q: 'Is the historical fire-risk reference data linked to either of Mary’s two claims?',
				why: "Negation/absence check: correct answer is no, it's a separate, unlinked reference dataset. Vector similarity may wrongly connect it to the claims since both mention 'fire'; graph correctly reports no edge exists between the reference data and either Claim node."
			},
			// The 5 below are verbatim from the data.world KG-vs-SQL benchmark paper's own
			// "Low Question/High Schema Complexity" question set -- deep multi-table joins that
			// only become answerable once the raw P&C CSV tables are imported (see the CSV import
			// panel in Step 1), not from the narrative text sample alone.
			{
				q: 'Return policy holders and the claims they have made and the corresponding catastrophe',
				why: 'Paper question, Low Question/High Schema Complexity: a 5+ table join (Party -[:AGREEMENT_PARTY_ROLE]-> Agreement/Policy -[:HAS_POLICY]<- PolicyCoverageDetail <-[:CLAIM_COVERAGE]- Claim -[:HAS_CATASTROPHE]-> Catastrophe). Graph walks the chain directly; vector would need every intermediate row in one retrieval to answer correctly.'
			},
			{
				q: 'Return agents and the policy they have sold that have had a claim and the corresponding catastrophe it had.',
				why: "Same join chain as above, rooted at the agent (Party_Role_Code = 'AG') instead of the policyholder -- tests whether retrieval distinguishes the agent's role from the policyholder's on the same Agreement_Party_Role edge."
			},
			{
				q: 'Return agents and the policy they have sold that have had a claim and the corresponding loss reserve amount by agent id, policy number and claim number',
				why: "Adds a 6th hop: Claim -[:HAS_AMOUNT]-> ClaimAmount tagged :Loss_Reserve (from Loss_Reserve.csv). Correctness also depends on resolving that a Policy's own identifier doubles as its parent Agreement's identifier (Policy IS-A Agreement in the source schema) -- a known limitation of a naming-convention-only CSV importer, since that supertype relationship isn't spelled out in any single column name."
			},
			{
				q: 'What are the loss payment, loss reserve, expense payment, expense reserve amount by claim number and corresponding policy number, policy holder, premium amount paid, the catastrophe it had, and the agent who sold it?',
				why: 'The paper’s own "High Question/High Schema Complexity" shape: one answer row per claim pulling from 4 Claim_Amount subtype tables plus Policy, Party (both roles), Premium and Catastrophe -- about as many hops as this dataset supports. Good stress test for whether graph retrieval’s result-count/traversal-depth limits start truncating the answer before vector would.'
			},
			{
				q: 'What are the loss payment, loss reserve, expense payment, expense reserve amount by claim number and corresponding policy number, policy holder and premium amount paid?',
				why: 'Same as above minus the catastrophe/agent columns -- useful as the "one hop shorter" control to see exactly where (if anywhere) graph retrieval starts dropping columns as join depth increases.'
			}
		]
	};

	let label = $state(initialLabel);
	let readyLabels = $state<string[]>([]);
	let ragMode = $state<'combined' | 'vector' | 'graph' | 'compare'>('compare');
	// Retrieval settings are kept per side so Vector and Graph can be tuned to comparable
	// conditions: the Vector column feeds 'vector' requests, the Graph column feeds 'graph' and
	// 'combined' requests (combined needs the graph parameters). Compare uses one column per call.
	let vec = $state({ topK: 100, temperature: 0, strict: true });
	let gr = $state({
		topK: 5,
		neighborLimit: 100,
		maxHops: 2,
		temperature: 0,
		strict: true,
		// Text-to-Cypher: the LLM writes one read-only query for counting/ranking/negation
		// questions, and its exact result leads the answer's context (graph/combined only).
		text2cypher: false,
		seedPriority: 'graph' as 'graph' | 'vector'
	});
	// Strict mode's whole point is deterministic, context-only output (including the backend's
	// exact "Not in knowledge base." fallback) -- a non-zero temperature works against that, so
	// force it to 0 whenever strict is on. The backend enforces this too regardless of what this
	// UI sends; mirroring it here just keeps the displayed value honest.
	$effect(() => {
		if (vec.strict) vec.temperature = 0;
	});
	$effect(() => {
		if (gr.strict) gr.temperature = 0;
	});
	let activeTopK = $derived(ragMode === 'vector' ? vec.topK : gr.topK);
	// Send earlier turns as history. Off makes every question stand alone -- what a benchmark run
	// wants, since an earlier answer (e.g. "Not in knowledge base.") otherwise biases the next one.
	let useHistory = $state(true);
	// Bumped by Clear: a response that was still in flight belongs to the old conversation and
	// is dropped instead of landing in (and becoming history of) the cleared one.
	let conversation = 0;
	let messages = $state<Message[]>([]);
	let input = $state('');
	let loading = $state(false);
	let showSettings = $state(false);
	const numCls =
		'w-14 border border-zinc-300 rounded px-1.5 py-0.5 text-xs font-mono bg-white focus:outline-none focus:ring-1 focus:ring-zinc-400';
	const checkCls = 'rounded border-zinc-300 text-zinc-800 focus:ring-zinc-400';
	let copiedId = $state<string | null>(null);
	let messagesEl: HTMLElement;

	type FailureMode = 'hallucination' | 'false_completeness' | null;

	interface Comparison {
		id: string;
		question: string;
		answerA: string;
		modeA: string;
		answerB: string;
		modeB: string;
		verdict: string | null;
		explanation: string | null;
		failureModeA: FailureMode;
		failureModeB: FailureMode;
		loading: boolean;
		error: boolean;
	}

	let comparisons = $state<Comparison[]>([]);
	let panelOpen = $state(true);
	let panelEl: HTMLElement | undefined = $state();
	// Guards the two onscroll handlers below from bouncing off each other -- syncScroll sets a
	// container's scrollTop programmatically, which itself fires that container's own scroll
	// event; without this flag that would immediately re-trigger a sync back the other way.
	let syncingScroll = false;

	function syncScroll(source: HTMLElement, target: HTMLElement) {
		if (syncingScroll) return;
		syncingScroll = true;
		const sourceRange = source.scrollHeight - source.clientHeight;
		const targetRange = target.scrollHeight - target.clientHeight;
		if (sourceRange > 0 && targetRange > 0) {
			target.scrollTop = (source.scrollTop / sourceRange) * targetRange;
		}
		requestAnimationFrame(() => (syncingScroll = false));
	}

	function handleMessagesScroll() {
		if (panelOpen && panelEl) syncScroll(messagesEl, panelEl);
	}

	function handlePanelScroll() {
		if (panelEl) syncScroll(panelEl, messagesEl);
	}

	// Dropdown options: known-ready knowledge bases, plus whatever label we were opened with
	// (in case it hasn't shown up in the labels list yet) so the select never renders empty.
	let labelOptions = $derived(Array.from(new Set([...readyLabels, initialLabel].filter(Boolean))));
	let probeQuestions = $derived(PROBE_QUESTIONS_BY_LABEL[label] ?? []);
	let recommendedSettings = $derived(RECOMMENDED_SETTINGS_BY_LABEL[label]);
	let usingRecommended = $derived(
		!!recommendedSettings &&
			vec.topK === recommendedSettings.topK &&
			gr.topK === recommendedSettings.topK &&
			gr.neighborLimit === recommendedSettings.neighborLimit &&
			gr.maxHops === recommendedSettings.maxHops &&
			gr.text2cypher === recommendedSettings.text2cypher
	);

	function applyRecommendedSettings() {
		if (!recommendedSettings) return;
		vec.topK = gr.topK = recommendedSettings.topK;
		gr.neighborLimit = recommendedSettings.neighborLimit;
		gr.maxHops = recommendedSettings.maxHops;
		gr.text2cypher = recommendedSettings.text2cypher;
	}

	onMount(() => {
		KnowledgeAPIService.knowledgeLabels()
			.then((res) => {
				readyLabels = Array.isArray(res) ? res : (res?.labels ?? []);
			})
			.catch(() => {});
	});

	$effect(() => {
		// eslint-disable-next-line @typescript-eslint/no-unused-vars -- read to register as an $effect dependency
		const _ = messages.length;
		setTimeout(() => messagesEl?.scrollTo({ top: messagesEl.scrollHeight, behavior: 'smooth' }), 0);
	});

	function uid() {
		return Math.random().toString(36).slice(2);
	}

	function formatTime(d: Date) {
		return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
	}

	// Turns before the question being sent -- the backend appends the question itself, so it must
	// not be in here too (it used to be: history was built after the question was added).
	function buildHistory() {
		if (!useHistory) return [];
		return messages
			.filter((m) => !m.error)
			.map((m) => ({ role: m.role as 'user' | 'assistant', content: m.content }));
	}

	function clearChat() {
		messages = [];
		conversation += 1;
	}

	// Runs a single request against a concrete (non-'compare') rag mode and appends its own
	// assistant message. Shared by normal sends and by 'compare' mode, which calls this twice and
	// uses the returned content to feed the judge call afterward.
	async function sendOne(
		question: string,
		history: { role: 'user' | 'assistant'; content: string }[],
		mode: 'combined' | 'vector' | 'graph'
	): Promise<string | undefined> {
		const assistantId = uid();
		const conv = conversation;
		const side = mode === 'vector' ? vec : gr;
		const { topK, strict, temperature } = side;
		const { neighborLimit, maxHops, seedPriority } = gr;
		const text2cypher = mode === 'vector' ? false : gr.text2cypher;
		try {
			const result = await KnowledgeAPIService.napoleonChat({
				question,
				label,
				history,
				topK,
				neighborLimit,
				maxHops,
				ragMode: mode,
				strict,
				temperature,
				seedPriority,
				text2cypher
			});

			const content: string =
				result?.answer ??
				result?.choice?.message?.content ??
				result?.response ??
				result?.message ??
				(typeof result === 'string' ? result : JSON.stringify(result));

			const graphContext: GraphEntry[] = result?.graphContext ?? result?.context ?? [];
			const cypherTrace: CypherTraceEntry[] = result?.cypherTrace ?? [];
			const vectorChunks: VectorChunkEntry[] = result?.vectorChunks ?? [];
			const groundingCheck: GroundingCheck | undefined = result?.groundingCheck;
			const sources: unknown[] = result?.sources ?? [];
			const reasoning: string | undefined = result?.reasoning;
			const model: string | undefined = result?.model;
			const retrievalInfo: RetrievalInfo | undefined = result?.retrievalInfo;
			const tokenUsage: TokenUsageEntry[] = result?.tokenUsage ?? [];
			const text2cypherResult: Text2CypherResult | undefined = result?.text2cypher;
			if (conv !== conversation) return undefined; // chat was cleared while this was in flight

			messages = [
				...messages,
				{
					id: assistantId,
					role: 'assistant',
					content,
					timestamp: new Date(),
					model,
					graphContext,
					cypherTrace,
					vectorChunks,
					groundingCheck,
					reasoning,
					sources,
					retrievalInfo,
					tokenUsage,
					text2cypher: text2cypherResult,
					ragMode: mode,
					strict,
					temperature,
					seedPriority
				}
			];
			return content;
		} catch (err) {
			if (conv !== conversation) return undefined;
			messages = [
				...messages,
				{
					id: assistantId,
					role: 'assistant',
					content: `Failed to get a response: ${err}`,
					timestamp: new Date(),
					error: true
				}
			];
			return undefined;
		}
	}

	// Judges the two answers 'compare' mode just generated and appends a result card to the
	// side panel. Runs after both sendOne() calls resolve, not woven into either of them, since
	// it needs both finished answers as input.
	async function analyzeComparison(
		question: string,
		answerA: string,
		modeA: string,
		answerB: string,
		modeB: string
	) {
		const id = uid();
		comparisons = [
			...comparisons,
			{
				id,
				question,
				answerA,
				modeA,
				answerB,
				modeB,
				verdict: null,
				explanation: null,
				failureModeA: null,
				failureModeB: null,
				loading: true,
				error: false
			}
		];
		try {
			const res = await KnowledgeAPIService.compareAnalyze({
				question,
				answerA,
				labelA: modeA,
				answerB,
				labelB: modeB
			});
			comparisons = comparisons.map((c) =>
				c.id === id
					? {
							...c,
							verdict: res?.verdict ?? null,
							explanation: res?.explanation ?? null,
							failureModeA: res?.failureModeA ?? null,
							failureModeB: res?.failureModeB ?? null,
							loading: false
						}
					: c
			);
		} catch {
			comparisons = comparisons.map((c) =>
				c.id === id ? { ...c, loading: false, error: true } : c
			);
		}
	}

	async function send(text?: string) {
		const question = (text ?? input).trim();
		if (!question || loading) return;
		input = '';

		const history = buildHistory();
		const userMsg: Message = { id: uid(), role: 'user', content: question, timestamp: new Date() };
		messages = [...messages, userMsg];
		loading = true;

		try {
			if (ragMode === 'compare') {
				// Two requests in a row against the same question/history — vector first, then
				// pure graph — so both answers land as separate, individually-tagged messages.
				// Deliberately graph, not combined: combined blends vector's own retrieved chunks
				// back in, which dilutes the contrast this mode exists to show -- confirmed directly
				// on a constraint question where combined reproduced vector's exact wrong answer
				// while pure graph got it right.
				const answerA = await sendOne(question, history, 'vector');
				const answerB = await sendOne(question, history, 'graph');
				if (answerA && answerB) {
					await analyzeComparison(question, answerA, 'vector', answerB, 'graph');
				}
			} else {
				await sendOne(question, history, ragMode);
			}
		} finally {
			loading = false;
		}
	}

	async function copyMessage(id: string, content: string) {
		await navigator.clipboard.writeText(content);
		copiedId = id;
		setTimeout(() => (copiedId = null), 2000);
	}

	function handleKeydown(e: KeyboardEvent) {
		if (e.key === 'Enter' && !e.shiftKey) {
			e.preventDefault();
			send();
		}
	}
</script>

<div class="flex h-full gap-0">
	<div
		class="flex flex-1 min-w-0 flex-col h-full bg-white rounded-xl border border-zinc-200 shadow-sm overflow-hidden"
	>
		<!-- Header -->
		<div class="flex items-center justify-between px-4 py-3 border-b border-zinc-200 bg-zinc-50">
			<div class="flex items-center gap-2 flex-wrap">
				<div class="w-2 h-2 rounded-full bg-indigo-500 shrink-0"></div>
				<span class="font-semibold text-sm text-zinc-800 shrink-0">Knowledge Chat</span>
				<!-- RAG mode segmented control -->
				<div class="flex rounded-md border border-zinc-300 bg-white text-[11px] overflow-hidden">
					{#each [{ value: 'combined', label: 'Combined', title: 'Vector + Graph retrieval' }, { value: 'vector', label: 'Vector', title: 'Vector search only' }, { value: 'graph', label: 'Graph', title: 'Graph traversal only' }, { value: 'compare', label: 'Compare', title: 'Send the question twice — Vector, then Graph — as separate answers' }] as const as mode (mode.value)}
						<button
							onclick={() => (ragMode = mode.value)}
							class="px-2.5 py-1 transition-colors border-r border-zinc-300 last:border-r-0"
							class:bg-zinc-800={ragMode === mode.value}
							class:text-white={ragMode === mode.value}
							class:text-zinc-500={ragMode !== mode.value}
							class:hover:bg-zinc-50={ragMode !== mode.value}
							title={mode.title}
						>
							{mode.label}
						</button>
					{/each}
				</div>
				{#if stats?.nodes || stats?.relationships}
					<span class="text-xs text-zinc-400">
						{#if stats.nodes}<span class="font-mono">{stats.nodes}</span> nodes{/if}
						{#if stats.nodes && stats.relationships}
							·
						{/if}
						{#if stats.relationships}<span class="font-mono">{stats.relationships}</span> relationships{/if}
					</span>
				{/if}
				<div class="flex items-center gap-1 text-xs">
					<span class="text-zinc-400">label:</span>
					<select
						bind:value={label}
						class="w-32 border border-zinc-300 rounded px-1.5 py-0.5 text-xs font-mono bg-white focus:outline-none focus:ring-1 focus:ring-zinc-400"
						title="Knowledge base to chat against"
					>
						{#each labelOptions as opt (opt)}
							<option value={opt}>{opt}</option>
						{/each}
					</select>
				</div>
				<button
					onclick={() => (showSettings = !showSettings)}
					class="text-[11px] font-mono text-zinc-400 hover:text-zinc-600 transition-colors"
					title="Click to adjust retrieval settings"
				>
					topK={activeTopK} · neighbors={gr.neighborLimit}
				</button>
			</div>
			<div class="flex items-center gap-2">
				{#if messages.length > 0}
					<button
						onclick={clearChat}
						class="text-xs text-zinc-500 hover:text-zinc-800 px-2 py-1 rounded hover:bg-zinc-100 transition-colors"
					>
						Clear
					</button>
				{/if}
				<button
					onclick={() => (showSettings = !showSettings)}
					class="text-zinc-500 hover:text-zinc-800 p-1.5 rounded hover:bg-zinc-100 transition-colors"
					class:text-zinc-800={showSettings}
					class:bg-zinc-100={showSettings}
					title="Settings"
					aria-label="Toggle settings"
				>
					<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
						<path
							stroke-linecap="round"
							stroke-linejoin="round"
							stroke-width="2"
							d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"
						/>
						<path
							stroke-linecap="round"
							stroke-linejoin="round"
							stroke-width="2"
							d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
						/>
					</svg>
				</button>
			</div>
		</div>

		<!-- Settings -->
		{#if showSettings}
			<div
				class="border-b border-zinc-200 bg-zinc-50 px-4 py-3 text-xs text-zinc-500 space-y-3 max-h-[55vh] overflow-y-auto"
			>
				<p class="leading-relaxed">
					Each question is sent to <code class="font-mono bg-zinc-100 px-1 rounded"
						>POST /napoleon-chat</code
					>
					with
					<code class="font-mono bg-zinc-100 px-1 rounded"
						>&#123; question, label, history, topK, neighborLimit, maxHops, ragMode &#125;</code
					>. History includes all prior messages in this session.
				</p>
				<div class="overflow-x-auto">
					<div
						class="grid min-w-[44rem] grid-cols-[7.5rem_minmax(11rem,1fr)_minmax(11rem,1fr)_minmax(14rem,1.6fr)] items-start gap-x-4 gap-y-2.5"
					>
						<span></span>
						<span class="border-b border-zinc-200 pb-1 font-medium text-zinc-700">Vector RAG</span>
						<span class="border-b border-zinc-200 pb-1 font-medium text-zinc-700">Graph RAG</span>
						<span class="border-b border-zinc-200 pb-1 font-medium text-zinc-700"
							>Comparable? / why they differ</span
						>

						<span
							class="text-zinc-600"
							title="How many seed entries pgvector returns for this query, ranked by similarity to the question — higher finds more candidates but can pull in weaker matches"
							>topK</span
						>
						<label class="flex items-center gap-2">
							<input type="number" bind:value={vec.topK} min="1" class={numCls} />
							<span class="text-zinc-400">(default 100)</span>
						</label>
						<label class="flex items-center gap-2">
							<input type="number" bind:value={gr.topK} min="1" class={numCls} />
							<span class="text-zinc-400">(default 5)</span>
						</label>
						<span class="text-[11px] leading-snug text-zinc-400"
							>Similar, not identical: vector passes the top-K chunks to the LLM; graph uses them
							only as seeds and then expands, so the same K gives graph more context. Keep equal as
							a starting point.</span
						>

						<span class="text-zinc-600" title="Max graph neighbors to expand per seed node in Neo4j"
							>neighborLimit</span
						>
						<span class="text-zinc-300" title="Vector search has no graph to expand">n/a</span>
						<label class="flex items-center gap-2">
							<input type="number" bind:value={gr.neighborLimit} min="1" max="100" class={numCls} />
							<span class="text-zinc-400">(default 100)</span>
						</label>
						<span class="text-[11px] leading-snug text-zinc-400"
							>No vector analogue: topK is vector's whole budget. Graph context is up to topK ×
							neighborLimit triplets, so 5 × 100 is far more than 5 chunks. Lower it (e.g. 10) for a
							similar context size.</span
						>

						<span
							class="text-zinc-600"
							title="How many relationship hops to walk out from each seed node in Neo4j (graph/combined modes) — 1 stops at direct neighbors, each extra hop also expands neighbors-of-neighbors. Capped at 5: unlike topK, each extra hop re-queries once per node the previous hop found, so cost grows fast on a dense graph"
							>maxHops</span
						>
						<span class="text-zinc-300" title="Vector search is a single similarity lookup"
							>n/a</span
						>
						<label class="flex items-center gap-2">
							<input type="number" bind:value={gr.maxHops} min="1" max="5" class={numCls} />
							<span class="text-zinc-400">(default 2, max 5)</span>
						</label>
						<span class="text-[11px] leading-snug text-zinc-400"
							>Vector has no traversal. 1 hop is closest to "only what sits right next to the
							match"; more hops reach facts no single chunk contains, which is the point of graph
							RAG.</span
						>

						<span
							class="text-zinc-600"
							title="LLM sampling temperature — lower = more deterministic">temp</span
						>
						<label class="flex items-center gap-2">
							<input
								type="number"
								bind:value={vec.temperature}
								min="0"
								max="2"
								step="0.1"
								disabled={vec.strict}
								title={vec.strict ? 'Forced to 0 by strict mode' : 'LLM sampling temperature'}
								class="{numCls} disabled:cursor-not-allowed disabled:opacity-50"
							/>
							{#if vec.strict}
								<span class="text-[10px] text-amber-600">forced to 0 by strict</span>
							{:else}
								<span class="text-zinc-400">(default 0.2)</span>
							{/if}
						</label>
						<label class="flex items-center gap-2">
							<input
								type="number"
								bind:value={gr.temperature}
								min="0"
								max="2"
								step="0.1"
								disabled={gr.strict}
								title={gr.strict ? 'Forced to 0 by strict mode' : 'LLM sampling temperature'}
								class="{numCls} disabled:cursor-not-allowed disabled:opacity-50"
							/>
							{#if gr.strict}
								<span class="text-[10px] text-amber-600">forced to 0 by strict</span>
							{:else}
								<span class="text-zinc-400">(default 0.2)</span>
							{/if}
						</label>
						<span class="text-[11px] leading-snug text-zinc-400"
							>Same meaning on both sides. Keep equal.</span
						>

						<span
							class="text-zinc-600"
							title="Strict mode — hard-blocks pre-training knowledge. System prompt: 'Answer ONLY using the knowledge graph context. If not present, respond: that information is not in the knowledge base.'"
							>strict</span
						>
						<label class="flex cursor-pointer select-none items-center gap-2">
							<input type="checkbox" bind:checked={vec.strict} class={checkCls} />
							{#if vec.strict}<span class="text-[10px] text-amber-600">knowledge-only</span>{/if}
						</label>
						<label class="flex cursor-pointer select-none items-center gap-2">
							<input type="checkbox" bind:checked={gr.strict} class={checkCls} />
							{#if gr.strict}<span class="text-[10px] text-amber-600">knowledge-only</span>{/if}
						</label>
						<span class="text-[11px] leading-snug text-zinc-400"
							>Same meaning on both sides. Keep equal for a fair comparison.</span
						>

						<span
							class="text-zinc-600"
							title="Text-to-Cypher — the LLM writes one read-only Cypher query for the question (counts, rankings, averages, negation) and its exact result leads the answer's context. Graph and combined modes only."
							>text-to-Cypher</span
						>
						<span class="text-zinc-300" title="Needs a graph database">n/a</span>
						<label class="flex cursor-pointer select-none items-center gap-2">
							<input type="checkbox" bind:checked={gr.text2cypher} class={checkCls} />
							{#if gr.text2cypher && ragMode === 'vector'}
								<span class="text-[10px] text-amber-600">not used in vector mode</span>
							{/if}
						</label>
						<span class="text-[11px] leading-snug text-zinc-400"
							>Graph-only: exact counting and negation that similarity search cannot do. Leave off
							to compare plain retrieval against plain retrieval.</span
						>

						<span class="text-zinc-600">Seed priority</span>
						<span class="text-zinc-300" title="Vector search only has one ranking">n/a</span>
						<div
							class="flex w-fit overflow-hidden rounded-md border border-zinc-300 bg-white text-[11px]"
						>
							{#each [{ value: 'graph', label: 'Graph first', title: 'Neo4j keyword matches first, vector second — best for explicit entity names ("First French Empire", "Duke of Wellington")' }, { value: 'vector', label: 'Vector first', title: 'pgvector cosine matches first, graph second — best for semantic/conceptual questions ("who led the French forces?")' }] as const as opt (opt.value)}
								<button
									onclick={() => (gr.seedPriority = opt.value)}
									class="border-r border-zinc-300 px-2.5 py-1 transition-colors last:border-r-0"
									class:bg-zinc-800={gr.seedPriority === opt.value}
									class:text-white={gr.seedPriority === opt.value}
									class:text-zinc-500={gr.seedPriority !== opt.value}
									class:hover:bg-zinc-50={gr.seedPriority !== opt.value}
									title={opt.title}
								>
									{opt.label}
								</button>
							{/each}
						</div>
						<span class="text-[11px] leading-snug text-zinc-400">
							{#if gr.seedPriority === 'graph'}Neo4j first: best for explicit entity names.{:else}pgvector
								first: best for semantic queries.{/if}
							"Vector first" makes graph seeds come from the same similarity search vector RAG uses, the
							closest match to equal starting conditions.
						</span>

						<span
							class="text-zinc-600"
							title="Chat history — send the earlier turns of this dialog with each question. Turn off to ask every question on its own (benchmarks), so earlier answers can't bias later ones."
							>chat history</span
						>
						<label class="col-span-2 flex cursor-pointer select-none items-center gap-2">
							<input type="checkbox" bind:checked={useHistory} class={checkCls} />
							<span class="text-zinc-400">applies to both</span>
							{#if !useHistory}
								<span class="text-[10px] text-amber-600">each question stands alone</span>
							{/if}
						</label>
						<span class="text-[11px] leading-snug text-zinc-400"
							>Shared, so both sides see identical conversations.</span
						>
					</div>
				</div>
				<p class="text-[10px] text-zinc-400">
					Vector requests use the Vector column; Graph requests use the Graph column. Combined needs
					the graph parameters, so it uses the Graph column. Compare sends one of each.
				</p>
				{#if recommendedSettings}
					<div class="flex items-center gap-3 flex-wrap">
						<button
							onclick={applyRecommendedSettings}
							disabled={usingRecommended}
							class="px-2.5 py-1 rounded-md border border-zinc-300 bg-white text-[11px] text-zinc-700 hover:bg-zinc-50 disabled:opacity-50 disabled:cursor-default transition-colors"
							title="topK={recommendedSettings.topK}, neighbors={recommendedSettings.neighborLimit}, hops={recommendedSettings.maxHops}, text-to-Cypher {recommendedSettings.text2cypher
								? 'on'
								: 'off'}"
						>
							{usingRecommended ? 'Using recommended settings' : 'Use recommended settings'}
						</button>
						<span class="text-zinc-400 text-[10px]">
							for '{label}': topK {recommendedSettings.topK} · neighbors {recommendedSettings.neighborLimit}
							· hops {recommendedSettings.maxHops} · text-to-Cypher {recommendedSettings.text2cypher
								? 'on'
								: 'off'}
						</span>
					</div>
				{/if}

				<!-- Probe questions -->
				<div class="space-y-1 pt-1 border-t border-zinc-200">
					<p class="text-[11px] font-medium text-zinc-500 mb-2">
						Probe questions — Vector vs Graph
					</p>
					<div class="space-y-1 max-h-56 overflow-y-auto pr-1">
						{#if probeQuestions.length === 0}
							<p class="text-zinc-400 text-[11px] italic px-1 py-1">
								No canned probe questions for '{label}' yet.
							</p>
						{/if}
						{#each probeQuestions as item, i (i)}
							<button
								onclick={() => {
									send(item.q);
									showSettings = false;
								}}
								class="w-full text-left rounded-lg border border-zinc-200 bg-white hover:border-indigo-300 hover:bg-indigo-50 transition-colors px-3 py-2 group"
							>
								<p
									class="text-zinc-700 group-hover:text-indigo-800 font-medium text-[11px] leading-snug"
								>
									{i + 1}. {item.q}
								</p>
								<p
									class="text-zinc-400 group-hover:text-indigo-500 text-[10px] leading-snug mt-0.5"
								>
									{item.why}
								</p>
							</button>
						{/each}
					</div>
				</div>
			</div>
		{/if}

		<!-- Messages -->
		<div
			bind:this={messagesEl}
			onscroll={handleMessagesScroll}
			class="flex-1 overflow-y-auto px-4 py-4 space-y-4 min-h-0"
		>
			{#if messages.length > 0}
				{#each messages as msg (msg.id)}
					{@const isAssistant = msg.role === 'assistant'}
					{@const isTyping =
						isAssistant && loading && msg === messages[messages.length - 1] && !msg.content}
					<div class="flex flex-col" class:items-end={msg.role === 'user'}>
						<div
							class="max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed"
							class:bg-zinc-800={msg.role === 'user'}
							class:text-white={msg.role === 'user'}
							class:rounded-br-sm={msg.role === 'user'}
							class:bg-zinc-100={isAssistant && !msg.error}
							class:text-zinc-900={isAssistant && !msg.error}
							class:rounded-bl-sm={isAssistant}
							class:bg-red-50={msg.error}
							class:text-red-700={msg.error}
							class:border={msg.error}
							class:border-red-200={msg.error}
						>
							{#if isTyping}
								<span class="flex gap-1 py-1">
									<span
										class="w-1.5 h-1.5 bg-zinc-400 rounded-full animate-bounce"
										style="animation-delay:0ms"
									></span>
									<span
										class="w-1.5 h-1.5 bg-zinc-400 rounded-full animate-bounce"
										style="animation-delay:150ms"
									></span>
									<span
										class="w-1.5 h-1.5 bg-zinc-400 rounded-full animate-bounce"
										style="animation-delay:300ms"
									></span>
								</span>
							{:else}
								<span class="whitespace-pre-wrap">{msg.content}</span>
							{/if}
						</div>

						{#if isAssistant && msg.reasoning}
							<details class="max-w-[85%] mt-1.5 text-[11px]">
								<summary class="cursor-pointer text-zinc-500 hover:text-zinc-700">
									Reasoning summary
								</summary>
								<div
									class="mt-1 whitespace-pre-wrap rounded-md border border-zinc-200 bg-white px-3 py-2 text-zinc-700"
								>
									{msg.reasoning}
								</div>
							</details>
						{/if}

						{#if isAssistant && msg.groundingCheck}
							{@const gcheck = msg.groundingCheck}
							{#if gcheck.grounded === false}
								<div
									class="max-w-[85%] mt-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-2 text-[11px] text-amber-800"
								>
									<p class="font-medium flex items-center gap-1">
										<svg
											class="w-3.5 h-3.5 shrink-0"
											fill="none"
											stroke="currentColor"
											viewBox="0 0 24 24"
										>
											<path
												stroke-linecap="round"
												stroke-linejoin="round"
												stroke-width="2"
												d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z"
											/>
										</svg>
										Grounding check flagged unsupported claims
									</p>
									<ul class="mt-1 ml-5 list-disc space-y-0.5">
										{#each gcheck.unsupportedClaims as claim, i (i)}
											<li>{claim}</li>
										{/each}
									</ul>
								</div>
							{:else if gcheck.grounded === null}
								<p class="max-w-[85%] mt-1 text-[10px] text-zinc-400 px-0.5">
									grounding check unavailable{gcheck.error ? `: ${gcheck.error}` : ''}
								</p>
							{:else}
								<p class="max-w-[85%] mt-1 text-[10px] text-emerald-600 px-0.5">
									✓ grounding check passed{gcheck.verifiedByQuery?.length
										? ` (${gcheck.verifiedByQuery.length} item(s) verified by the Cypher result)`
										: ''}
								</p>
							{/if}
						{/if}

						{#if isAssistant && msg.text2cypher}
							{@const t2c = msg.text2cypher}
							<details class="max-w-[85%] mt-1.5 text-[11px]">
								<summary
									class="cursor-pointer text-zinc-400 hover:text-zinc-600 select-none list-none"
									class:text-amber-600={!!t2c.error}
								>
									{#if t2c.error}
										text-to-Cypher failed{t2c.cypher ? '' : ` — ${t2c.error}`}
									{:else}
										text-to-Cypher · {t2c.rowCount ?? 0} row(s){t2c.cached
											? ' · cached query'
											: ''}{(t2c.attempts ?? 1) > 1 ? ' · after retry' : ''}
									{/if}
								</summary>
								{#if t2c.cypher}
									<pre
										class="mt-1 whitespace-pre-wrap break-words rounded-md bg-zinc-50 border border-zinc-200 px-2 py-1.5 font-mono text-[10px] text-zinc-700">{t2c.cypher}</pre>
								{/if}
								{#if t2c.error && t2c.cypher}
									<p class="mt-1 text-amber-700">{t2c.error}</p>
								{/if}
								{#if t2c.rows && t2c.rows.length > 0}
									<div class="mt-1 overflow-x-auto">
										<table class="text-[10px] text-zinc-600 border-collapse">
											<thead>
												<tr>
													{#each t2c.columns ?? Object.keys(t2c.rows[0]) as col (col)}
														<th class="text-left font-medium pr-3 pb-0.5 border-b border-zinc-200"
															>{col}</th
														>
													{/each}
												</tr>
											</thead>
											<tbody>
												{#each t2c.rows as row, i (i)}
													<tr>
														{#each t2c.columns ?? Object.keys(row) as col (col)}
															<td class="pr-3 py-0.5 align-top"
																>{Array.isArray(row[col])
																	? (row[col] as unknown[]).join(', ')
																	: String(row[col] ?? '')}</td
															>
														{/each}
													</tr>
												{/each}
											</tbody>
										</table>
									</div>
								{/if}
							</details>
						{/if}

						{#if isAssistant && msg.graphContext && msg.graphContext.length > 0}
							{@const gc = msg.graphContext}
							<details class="max-w-[85%] mt-1.5 text-[11px]">
								<summary
									class="cursor-pointer text-zinc-400 hover:text-zinc-600 select-none list-none flex items-center gap-1"
								>
									<svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
										<path
											stroke-linecap="round"
											stroke-linejoin="round"
											stroke-width="2"
											d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7"
										/>
									</svg>
									{gc.length} graph {gc.length === 1 ? 'node' : 'nodes'} used
									{#if msg.cypherTrace && msg.cypherTrace.length > 0}
										· {msg.cypherTrace.length} Cypher {msg.cypherTrace.length === 1
											? 'query'
											: 'queries'}
									{/if}
								</summary>
								<div class="mt-1 rounded-lg border border-zinc-200 bg-white overflow-hidden">
									<table class="w-full text-[10px]">
										<thead>
											<tr class="bg-zinc-50 text-zinc-500">
												<th class="text-left px-2 py-1 font-medium">Node</th>
												<th class="text-left px-2 py-1 font-medium">Relationship</th>
												<th class="text-left px-2 py-1 font-medium">Neighbor</th>
											</tr>
										</thead>
										<tbody>
											{#each gc as row, i (i)}
												<tr class="border-t border-zinc-100">
													<td class="px-2 py-1 text-zinc-700">{row.node}</td>
													<td class="px-2 py-1 font-mono text-indigo-600">{row.relationship}</td>
													<td class="px-2 py-1 text-zinc-700">
														{row.neighbor}
														{#if row.neighborLabels?.length}
															<span class="text-zinc-400">({row.neighborLabels.join(', ')})</span>
														{/if}
													</td>
												</tr>
											{/each}
										</tbody>
									</table>
									{#if msg.cypherTrace && msg.cypherTrace.length > 0}
										{@const trace = msg.cypherTrace}
										<div class="border-t border-zinc-200">
											<p
												class="px-2 py-1 bg-zinc-50 text-zinc-500 font-medium border-b border-zinc-200"
											>
												{trace.length} Cypher {trace.length === 1 ? 'query' : 'queries'} run
											</p>
											<div class="divide-y divide-zinc-100">
												{#each trace as t, i (i)}
													<div class="p-2 space-y-1">
														<div class="flex items-center justify-between gap-2">
															<span class="text-zinc-500 font-medium">{t.stage}</span>
															<span class="text-zinc-400 shrink-0"
																>{t.resultCount} row{t.resultCount === 1 ? '' : 's'}</span
															>
														</div>
														<pre
															class="font-mono text-[10px] text-indigo-700 bg-indigo-50 rounded px-1.5 py-1 whitespace-pre-wrap wrap-break-word">{t.query}</pre>
														<pre
															class="font-mono text-[10px] text-zinc-500 whitespace-pre-wrap wrap-break-word">{JSON.stringify(
																t.params
															)}</pre>
													</div>
												{/each}
											</div>
										</div>
									{/if}
								</div>
							</details>
						{/if}

						{#if isAssistant && msg.vectorChunks && msg.vectorChunks.length > 0}
							{@const chunks = msg.vectorChunks}
							<details class="max-w-[85%] mt-1.5 text-[11px]">
								<summary
									class="cursor-pointer text-zinc-400 hover:text-zinc-600 select-none list-none flex items-center gap-1"
								>
									<svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
										<path
											stroke-linecap="round"
											stroke-linejoin="round"
											stroke-width="2"
											d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
										/>
									</svg>
									{chunks.length} chunk{chunks.length === 1 ? '' : 's'} retrieved from vector DB
								</summary>
								<div
									class="mt-1 rounded-lg border border-zinc-200 bg-white overflow-hidden divide-y divide-zinc-100"
								>
									{#each chunks as c, i (i)}
										<div class="p-2 space-y-1">
											<div class="flex items-center gap-2">
												<span
													class="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-600 font-mono text-[10px]"
													>{c.sourceType}</span
												>
												<span class="text-zinc-500 font-medium">{c.name}</span>
											</div>
											<p class="text-zinc-600 whitespace-pre-wrap">{c.text}</p>
										</div>
									{/each}
								</div>
							</details>
						{/if}

						{#if isAssistant && msg.tokenUsage && msg.tokenUsage.length > 0}
							{@const usage = msg.tokenUsage}
							{@const totalTokens = usage.reduce((sum, u) => sum + u.totalTokens, 0)}
							<details open class="max-w-[85%] mt-1.5 text-[11px]">
								<summary
									class="cursor-pointer text-zinc-400 hover:text-zinc-600 select-none list-none flex items-center gap-1"
								>
									<svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
										<path
											stroke-linecap="round"
											stroke-linejoin="round"
											stroke-width="2"
											d="M13 10V3L4 14h7v7l9-11h-7z"
										/>
									</svg>
									{totalTokens} tokens total{usage.length > 1 ? ` in ${usage.length} steps` : ''}
								</summary>
								<div
									class="mt-1 rounded-lg border border-zinc-200 bg-white overflow-hidden divide-y divide-zinc-100"
								>
									{#each usage as u, i (i)}
										<div class="p-2 flex items-center justify-between gap-2">
											<span class="text-zinc-600">{u.step}</span>
											<span class="font-mono text-zinc-400">
												{u.promptTokens} prompt + {u.completionTokens} completion =
												<span class="text-zinc-600 font-medium">{u.totalTokens}</span>
											</span>
										</div>
									{/each}
								</div>
							</details>
						{/if}

						{#if isAssistant && (msg.retrievalInfo || msg.ragMode)}
							{@const ri = msg.retrievalInfo}
							<div
								class="max-w-[85%] mt-1 flex items-center gap-2 flex-wrap text-[10px] text-zinc-400 px-0.5"
							>
								{#if msg.ragMode}
									<span
										class="px-1.5 py-0.5 rounded font-medium text-[10px]"
										class:bg-zinc-100={msg.ragMode === 'combined'}
										class:text-zinc-500={msg.ragMode === 'combined'}
										class:bg-indigo-100={msg.ragMode === 'vector'}
										class:text-indigo-600={msg.ragMode === 'vector'}
										class:bg-emerald-100={msg.ragMode === 'graph'}
										class:text-emerald-700={msg.ragMode === 'graph'}
										title="Retrieval mode used for this request">{msg.ragMode}</span
									>
									<span class="text-zinc-300">·</span>
								{/if}
								{#if ri?.seedNodes && ri.seedNodes.length > 0}
									<span title="Seed nodes retrieved from pgvector">
										seeds: {ri.seedNodes.slice(0, 3).join(', ')}{ri.seedNodes.length > 3
											? ` +${ri.seedNodes.length - 3}`
											: ''}
									</span>
									<span class="text-zinc-300">·</span>
								{/if}
								{#if ri?.contextTriplets !== undefined}
									<span title="Total graph triplets used as context"
										>{ri.contextTriplets} triplets</span
									>
									<span class="text-zinc-300">·</span>
								{/if}
								{#if ri}
									<span title="topK used for this request">topK={ri.topK ?? activeTopK}</span>
									<span class="text-zinc-300">·</span>
									<span title="neighborLimit used for this request"
										>neighbors={ri.neighborLimit ?? gr.neighborLimit}</span
									>
									<span class="text-zinc-300">·</span>
									<span title="maxHops used for this request">hops={ri.maxHops ?? gr.maxHops}</span>
									<span class="text-zinc-300">·</span>
									<span title="LLM temperature used for this request"
										>temp={ri.temperature ?? msg.temperature}</span
									>
								{/if}
								{#if msg.strict}
									<span class="text-zinc-300">·</span>
									<span
										class="text-amber-600 font-medium"
										title="Strict mode — pre-training knowledge blocked">strict</span
									>
								{/if}
								{#if msg.seedPriority || ri?.seedPriority}
									<span class="text-zinc-300">·</span>
									<span title="Seed priority used for this request"
										>seeds: {ri?.seedPriority ?? msg.seedPriority}-first</span
									>
								{/if}
								{#if ri?.text2cypher}
									<span class="text-zinc-300">·</span>
									<span
										class="text-indigo-600 font-medium"
										title="Text-to-Cypher ran for this request">text-to-Cypher</span
									>
								{/if}
							</div>
						{/if}

						{#if isAssistant && msg.sources && msg.sources.length > 0}
							<details class="max-w-[85%] mt-1 text-[11px]">
								<summary
									class="cursor-pointer text-zinc-400 hover:text-zinc-600 select-none list-none flex items-center gap-1"
								>
									<svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
										<path
											stroke-linecap="round"
											stroke-linejoin="round"
											stroke-width="2"
											d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
										/>
									</svg>
									{msg.sources.length}
									{msg.sources.length === 1 ? 'source' : 'sources'}
								</summary>
								<div
									class="mt-1 rounded-lg border border-zinc-200 bg-white px-3 py-2 font-mono text-[10px] text-zinc-600 overflow-x-auto"
								>
									<pre class="whitespace-pre-wrap">{JSON.stringify(msg.sources, null, 2)}</pre>
								</div>
							</details>
						{/if}

						<div class="flex items-center gap-2 mt-1 px-1">
							<span class="text-[10px] text-zinc-400">{formatTime(msg.timestamp)}</span>
							{#if msg.model}
								<span class="text-[10px] text-zinc-300 font-mono">{msg.model}</span>
							{/if}
							{#if isAssistant && msg.content && !msg.error}
								<button
									onclick={() => copyMessage(msg.id, msg.content)}
									class="text-[10px] text-zinc-400 hover:text-zinc-600 transition-colors"
									title="Copy"
								>
									{copiedId === msg.id ? '✓ copied' : 'copy'}
								</button>
							{/if}
						</div>
					</div>
				{/each}
			{/if}
		</div>

		<!-- Input -->
		<div class="border-t border-zinc-200 px-3 py-3">
			<div class="flex items-end gap-2">
				<textarea
					bind:value={input}
					onkeydown={handleKeydown}
					placeholder="Ask about the knowledge base… (Enter to send)"
					rows="2"
					disabled={loading}
					class="flex-1 resize-none rounded-xl border border-zinc-300 px-3 py-2 text-sm placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-zinc-400 disabled:opacity-50"
				></textarea>
				<button
					onclick={() => send()}
					disabled={!input.trim() || loading}
					class="shrink-0 w-9 h-9 flex items-center justify-center rounded-xl bg-zinc-800 text-white hover:bg-zinc-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
					aria-label="Send"
				>
					{#if loading}
						<span
							class="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"
						></span>
					{:else}
						<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
							<path
								stroke-linecap="round"
								stroke-linejoin="round"
								stroke-width="2"
								d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8"
							/>
						</svg>
					{/if}
				</button>
			</div>
			<p class="text-[10px] text-zinc-400 mt-1.5 pl-1">Shift+Enter for newline</p>
		</div>
	</div>

	{#if comparisons.length > 0}
		<button
			onclick={() => (panelOpen = !panelOpen)}
			class="shrink-0 w-4 flex items-center justify-center border-y border-zinc-200 bg-zinc-50 hover:bg-zinc-100 transition-colors rounded-sm"
			aria-label={panelOpen ? 'Collapse comparison panel' : 'Expand comparison panel'}
			title={panelOpen ? 'Collapse comparison panel' : 'Expand comparison panel'}
		>
			<svg
				class="w-3 h-3 text-zinc-400 transition-transform"
				class:rotate-180={!panelOpen}
				fill="none"
				stroke="currentColor"
				viewBox="0 0 24 24"
			>
				<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 19l-7-7 7-7" />
			</svg>
		</button>
		<div
			bind:this={panelEl}
			onscroll={handlePanelScroll}
			class="overflow-y-auto rounded-xl bg-zinc-50 transition-[width] duration-200 ease-in-out shrink-0"
			class:w-96={panelOpen}
			class:w-0={!panelOpen}
			class:border={panelOpen}
			class:border-zinc-200={panelOpen}
			class:px-3={panelOpen}
			class:py-4={panelOpen}
		>
			{#if panelOpen}
				<h3 class="text-xs font-semibold text-zinc-500 uppercase tracking-wide px-1 mb-3">
					Compare Analysis
				</h3>
				<div class="space-y-3">
					{#each comparisons as c (c.id)}
						<div class="rounded-xl border border-zinc-200 bg-white p-3 text-xs space-y-2">
							<p class="text-zinc-500 font-medium line-clamp-2" title={c.question}>{c.question}</p>
							{#if c.loading}
								<p class="text-zinc-400 flex items-center gap-1.5">
									<span
										class="w-2.5 h-2.5 border-2 border-zinc-400 border-t-transparent rounded-full animate-spin"
									></span>
									Judging…
								</p>
							{:else if c.error}
								<p class="text-red-500">Failed to analyze this comparison.</p>
							{:else}
								<div class="flex items-center gap-1.5">
									<span class="text-zinc-400">Verdict:</span>
									<span
										class="px-1.5 py-0.5 rounded font-medium"
										class:bg-indigo-100={c.verdict === c.modeA}
										class:text-indigo-600={c.verdict === c.modeA}
										class:bg-zinc-100={c.verdict === c.modeB}
										class:text-zinc-600={c.verdict === c.modeB}
										class:bg-amber-100={c.verdict === 'tie'}
										class:text-amber-700={c.verdict === 'tie'}
									>
										{c.verdict}
									</span>
								</div>
								{#if c.failureModeA || c.failureModeB}
									<div class="flex items-center gap-1.5 flex-wrap">
										{#if c.failureModeA}
											<span
												class="px-1.5 py-0.5 rounded font-medium bg-red-100 text-red-700"
												title="{c.modeA}'s answer shows this failure pattern"
											>
												{c.modeA}: {c.failureModeA === 'hallucination'
													? 'hallucination'
													: 'incomplete presented as complete'}
											</span>
										{/if}
										{#if c.failureModeB}
											<span
												class="px-1.5 py-0.5 rounded font-medium bg-red-100 text-red-700"
												title="{c.modeB}'s answer shows this failure pattern"
											>
												{c.modeB}: {c.failureModeB === 'hallucination'
													? 'hallucination'
													: 'incomplete presented as complete'}
											</span>
										{/if}
									</div>
								{/if}
								<p class="text-zinc-600 leading-relaxed">{c.explanation}</p>
							{/if}
						</div>
					{/each}
				</div>
			{/if}
		</div>
	{/if}
</div>
