const apiUrl = import.meta.env.VITE_API_URL;

import { FetchMethods, handleFetch } from '$lib/utils/fetch';
import { fetchAuthToken } from '$lib/utils/token';
import { createSseParser, type SseMessage } from '$lib/utils/ontology';
import { mockTemplates, mockTemplate, mockStructures } from '$lib/assets/mockData';
// import { mockCategories } from 'store/mocked/mockCategories';
import type { UploadDTO } from '$lib/interfaces/google-client/ListFilesDTO';

async function getGenres() {
	return await handleFetch(`${apiUrl}/movies/genres`, FetchMethods.GET);
}

async function getAllMovies(genre?: string) {
	const query = genre && genre !== 'all' ? `?genre=${encodeURIComponent(genre)}` : '';
	return await handleFetch(`${apiUrl}/getAllMovies${query}`, FetchMethods.GET);
}

async function runPagespeed(url: string, strategy: 'mobile' | 'desktop') {
	const params = new URLSearchParams({ url, strategy });
	return await handleFetch(`${apiUrl}/performance/pagespeed?${params}`, FetchMethods.GET);
}

async function getMetric(panel: string, range: string) {
	const params = new URLSearchParams({ range });
	return await handleFetch(
		`${apiUrl}/performance/metrics/${encodeURIComponent(panel)}?${params}`,
		FetchMethods.GET
	);
}

async function getTraceList(kind: string, range: string) {
	const params = new URLSearchParams({ range });
	return await handleFetch(
		`${apiUrl}/performance/traces/list/${encodeURIComponent(kind)}?${params}`,
		FetchMethods.GET
	);
}

async function getTraceSeries(panel: string, range: string) {
	const params = new URLSearchParams({ range });
	return await handleFetch(
		`${apiUrl}/performance/traces/series/${encodeURIComponent(panel)}?${params}`,
		FetchMethods.GET
	);
}

async function getTrace(traceId: string) {
	return await handleFetch(
		`${apiUrl}/performance/traces/id/${encodeURIComponent(traceId)}`,
		FetchMethods.GET
	);
}

async function earthquakeRange() {
	return await handleFetch(`${apiUrl}/earthquakes/range`, FetchMethods.GET);
}

async function earthquakeDaily(from: string, to: string) {
	const params = new URLSearchParams({ from, to });
	return await handleFetch(`${apiUrl}/earthquakes/daily?${params}`, FetchMethods.GET);
}

async function suggestSections(text: string) {
	return await handleFetch(`${apiUrl}/knowledge/suggest-sections`, FetchMethods.POST, {}, { text });
}

async function suggestGraph(text: string) {
	return await handleFetch(`${apiUrl}/knowledge/suggest-graph`, FetchMethods.POST, {}, { text });
}

async function napoleonChat(payload: {
	question: string;
	label: string;
	history?: { role: 'user' | 'assistant'; content: string }[];
	topK?: number;
	neighborLimit?: number;
	maxHops?: number;
	ragMode?: 'combined' | 'vector' | 'graph';
	strict?: boolean;
	temperature?: number;
	seedPriority?: 'graph' | 'vector';
	text2cypher?: boolean;
}) {
	return await handleFetch(`${apiUrl}/napoleon-chat`, FetchMethods.POST, {}, payload);
}

async function knowledgeDelete(label: string) {
	return await handleFetch(`${apiUrl}/knowledge/${encodeURIComponent(label)}`, FetchMethods.DELETE);
}

async function knowledgeClearCache(cache?: 'suggestGraph' | 'suggestSections') {
	const path = cache ? `/knowledge/cache/${cache}` : '/knowledge/cache';
	return await handleFetch(`${apiUrl}${path}`, FetchMethods.DELETE);
}

async function knowledgeStatus() {
	return await handleFetch(`${apiUrl}/knowledge/status`, FetchMethods.GET);
}

async function knowledgeLabels() {
	return await handleFetch(`${apiUrl}/knowledge/labels`, FetchMethods.GET);
}

async function compareAnalyze(payload: {
	question: string;
	answerA: string;
	labelA: string;
	answerB: string;
	labelB: string;
}) {
	return await handleFetch(`${apiUrl}/knowledge/compare-analyze`, FetchMethods.POST, {}, payload);
}

async function knowledgeImportCsv(
	label: string,
	files: { name: string; content: string }[],
	deepAnalysis = false
) {
	return await handleFetch(
		`${apiUrl}/knowledge/import-csv`,
		FetchMethods.POST,
		{},
		{
			label,
			files,
			deepAnalysis
		}
	);
}

async function knowledgeGraph(label: string) {
	return await handleFetch(
		`${apiUrl}/knowledge/graph/${encodeURIComponent(label)}`,
		FetchMethods.GET
	);
}

async function knowledgeNode(label: string, name: string) {
	return await handleFetch(
		`${apiUrl}/knowledge/graph/${encodeURIComponent(label)}/node?name=${encodeURIComponent(name)}`,
		FetchMethods.GET
	);
}

async function knowledgeHierarchy(label: string) {
	return await handleFetch(
		`${apiUrl}/knowledge/graph/${encodeURIComponent(label)}/hierarchy`,
		FetchMethods.GET
	);
}

function ontologyUrl(label: string, tail = '') {
	return `${apiUrl}/knowledge/ontology/${encodeURIComponent(label)}${tail}`;
}

async function ontologyOverview(label: string) {
	return await handleFetch(ontologyUrl(label), FetchMethods.GET);
}

async function ontologySave(label: string, stage: string, payload: Record<string, unknown>) {
	return await handleFetch(ontologyUrl(label, `/${stage}`), FetchMethods.PUT, {}, payload);
}

async function ontologyPropose(label: string, stage: string) {
	return await handleFetch(ontologyUrl(label, `/${stage}/propose`), FetchMethods.POST);
}

async function ontologyApprove(label: string, stage: string) {
	return await handleFetch(ontologyUrl(label, `/${stage}/approve`), FetchMethods.POST);
}

async function ontologyReset(label: string) {
	return await handleFetch(ontologyUrl(label), FetchMethods.DELETE);
}

/** Builds the graph from the approved stages; calls onMessage for every server-sent event. */
async function ontologyPopulate(
	label: string,
	replace: boolean,
	onMessage: (message: SseMessage) => void
) {
	const token = await fetchAuthToken();
	const headers: Record<string, string> = { 'Content-Type': 'application/json' };
	if (token) headers['Authorization'] = `Bearer ${token}`;
	const res = await fetch(ontologyUrl(label, '/populate'), {
		method: 'POST',
		headers,
		body: JSON.stringify({ replace })
	});
	if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
	const reader = res.body.getReader();
	const decoder = new TextDecoder();
	const parse = createSseParser();
	while (true) {
		const { done, value } = await reader.read();
		if (done) break;
		parse(decoder.decode(value, { stream: true })).forEach(onMessage);
	}
}

async function knowledgeBuilds(label: string) {
	return await handleFetch(
		`${apiUrl}/knowledge/builds?label=${encodeURIComponent(label)}`,
		FetchMethods.GET
	);
}

async function knowledgeBuild(id: string) {
	return await handleFetch(
		`${apiUrl}/knowledge/builds/${encodeURIComponent(id)}`,
		FetchMethods.GET
	);
}

async function knowledgeBuildChunks(id: string) {
	return await handleFetch(
		`${apiUrl}/knowledge/builds/${encodeURIComponent(id)}/chunks`,
		FetchMethods.GET
	);
}

async function knowledgeBuildResume(id: string) {
	return await handleFetch(
		`${apiUrl}/knowledge/builds/${encodeURIComponent(id)}/resume`,
		FetchMethods.POST
	);
}

async function knowledgeBuildRetryFailed(id: string) {
	return await handleFetch(
		`${apiUrl}/knowledge/builds/${encodeURIComponent(id)}/retry-failed`,
		FetchMethods.POST
	);
}

async function getProductHierarchy() {
	return {
		id: 'GPH:3042193b-f710-4187-94ff-3f4a0e65faf6',
		type: 'ROOT_NODE',
		nodeKey: 'producthierarchytree',
		label: {
			key: '123',
			entityId: 'GPH:0e929655-b0a9-4e76-aa00-f1273043c818',
			entityType: 'product-hierarchy',
			lang: 'en-US',
			text: 'ACT 52'
		},
		children: [
			{
				id: 'GPH:4c002d48-5f6d-44ca-bb2e-eaaf861e3d35',
				type: 'PRODUCT_GROUP',
				nodeKey: 'carbonadsorber',
				label: {
					key: '123',
					entityId: 'GPH:0e929655-b0a9-4e76-aa00-f1273043c818',
					entityType: 'product-hierarchy',
					lang: 'en-US',
					text: 'ACT 52'
				},
				children: [
					{
						id: 'GPH:1b2436d8-1560-4e93-a5fa-de35dcb1b3ef',
						type: 'SERIES',
						nodeKey: 'ACT',
						label: {
							key: '123',
							entityId: 'GPH:0e929655-b0a9-4e76-aa00-f1273043c818',
							entityType: 'product-hierarchy',
							lang: 'en-US',
							text: 'ACT 52'
						},
						children: [
							{
								id: 'GPH:ceb20474-5b88-4356-a6a2-3ec1242a80d8',
								type: 'SERIES_VERSION',
								nodeKey: 'ACT.MDM.1',
								label: {
									key: '123',
									entityId: 'GPH:0e929655-b0a9-4e76-aa00-f1273043c818',
									entityType: 'product-hierarchy',
									lang: 'en-US',
									text: 'ACT 52'
								},
								children: [
									{
										id: 'GPH:52653c9c-8c48-4ff6-b1f3-8b528e523ed2',
										type: 'DESIGN',
										nodeKey: 'ACTbase',
										label: {
											key: '123',
											entityId: 'GPH:0e929655-b0a9-4e76-aa00-f1273043c818',
											entityType: 'product-hierarchy',
											lang: 'en-US',
											text: 'ACT 52'
										},
										children: [
											{
												id: 'GPH:2fb73d9e-7a55-4b04-a0cf-f1ac529ca866',
												type: 'Product',
												nodeKey: 'ACT16',
												label: {
													key: '123',
													entityId: 'GPH:2fb73d9e-7a55-4b04-a0cf-f1ac529ca866',
													entityType: 'product-hierarchy',
													lang: 'en-US',
													text: 'Product 2'
												},
												position: 1
											},
											{
												id: 'GPH:ffd004bc-5fa2-49a0-9f59-c9b6a07e2b26',
												type: 'Product',
												nodeKey: 'ACT23',
												label: {
													key: '123',
													entityId: 'GPH:ffd004bc-5fa2-49a0-9f59-c9b6a07e2b26',
													entityType: 'product-hierarchy',
													lang: 'en-US',
													text: 'Product 1'
												},
												position: 2
											},
											{
												id: 'GPH:928aa4f6-5525-4d78-8641-7519f9e68053',
												type: 'Product',
												nodeKey: 'ACT34',
												label: {
													key: '123',
													entityId: 'GPH:928aa4f6-5525-4d78-8641-7519f9e68053',
													entityType: 'product-hierarchy',
													lang: 'en-US',
													text: 'Product 3'
												},
												position: 3
											},
											{
												id: 'GPH:0e929655-b0a9-4e76-aa00-f1273043c818',
												type: 'Product',
												nodeKey: 'ACT52',
												label: {
													key: '123',
													entityId: 'GPH:0e929655-b0a9-4e76-aa00-f1273043c818',
													entityType: 'product-hierarchy',
													lang: 'en-US',
													text: 'Product 4'
												},
												position: 4
											}
										]
									}
								]
							}
						]
					}
				]
			}
		]
	};

	// const url = new URL(`${apiUrl}/pim/api/v1/product-hierarchy`);
	// url.searchParams.append('language', get(currentLanguage));

	// return await handleFetch(url, FetchMethods.GET);
}

// async function getCategoriesHierarchy() {
// 	return mockCategories;
// }

async function listDriveFiles(folderId: string) {
	return await handleFetch(
		`${apiUrl}/pim/api/v1/google-drive/list?folderId=${folderId}`,
		FetchMethods.GET
	);
}

async function uploadPrices(payload: UploadDTO) {
	return await handleFetch(
		`${apiUrl}/pim/api/v1/movies/files/uploads`,
		FetchMethods.POST,
		{},
		payload
	);
}

async function getHistoryUploads(query: any) {
	return {
		content: [
			{
				id: 1,
				filename: 'test_sk.txt',
				externalFileId: '13qsuecO6Hvvbx9wMq2SvfaEhDhWhZIxQ',
				externalBucketPath: 'DEV/priceData/in/test_sk.txt',
				mimeType: 'text/plain',
				size: '4 B',
				status: 'STARTED',
				processingType: 'priceData',
				processingId: '5240f5ac-9029-48f3-b5dd-88d60b22c46c',
				uploadedUrl: 's3://hcp-f0d3380c-057b-44f3-b351-406806116fcd/DEV/priceData/in/test_sk.txt',
				attemptCount: 0,
				lastErrorMessage: null,
				lastModifiedDate: 1764680994110,
				lastModifiedBy: 'system:priceData-processor',
				createdDate: 1764680983552,
				createdBy: 'pan_kharkov',
				version: 6,
				googleDriveUrl:
					'https://drive.google.com/drive/folders/1sjB6UHIB-GQTuNrpfgWSvlm-VEOet0gX?usp=drive_link',
				folderName: ''
			},
			{
				id: 3,
				filename: 'Deutschland_0002_2026_K.xlsx',
				externalFileId: '1bpRf8bKaoWNE9XC2nBOF22GRvkkkb_wn',
				externalBucketPath: 'DEV/priceData/in/Deutschland_0002_2026_K.xlsx',
				mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
				size: '224.4 kB',
				status: 'STARTED',
				processingType: 'priceData',
				processingId: 'a889f343-86b2-4765-b279-96b1f3d735ae',
				uploadedUrl:
					's3://hcp-f0d3380c-057b-44f3-b351-406806116fcd/DEV/priceData/in/Deutschland_0002_2026_K.xlsx',
				attemptCount: 0,
				lastErrorMessage: null,
				lastModifiedDate: 1764867396440,
				lastModifiedBy: 'system:priceData-processor',
				createdDate: 1764842380213,
				createdBy: 'pan_tomozei',
				version: 2448,
				googleDriveUrl: null,
				folderName: null
			},
			{
				id: 4,
				filename: 'Deutschland_0002_2026_K.xlsx',
				externalFileId: '1bpRf8bKaoWNE9XC2nBOF22GRvkkkb_wn',
				externalBucketPath: 'DEV/priceData/in/Deutschland_0002_2026_K.xlsx',
				mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
				size: '224.4 kB',
				status: 'STARTED',
				processingType: 'priceData',
				processingId: '35d6cc90-5bac-49d5-b88a-0f9ab9389d63',
				uploadedUrl:
					's3://hcp-f0d3380c-057b-44f3-b351-406806116fcd/DEV/priceData/in/Deutschland_0002_2026_K.xlsx',
				attemptCount: 0,
				lastErrorMessage: null,
				lastModifiedDate: 1764867313093,
				lastModifiedBy: 'system:priceData-processor',
				createdDate: 1764844235860,
				createdBy: 'pan_tomozei',
				version: 2112,
				googleDriveUrl: null,
				folderName: null
			},
			{
				id: 9,
				filename: 'Deutschland_0002_2026_K.xlsx',
				externalFileId: '1bpRf8bKaoWNE9XC2nBOF22GRvkkkb_wn',
				externalBucketPath: 'DEV/priceData/in/Deutschland_0002_2026_K.xlsx',
				mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
				size: '224.6 kB',
				status: 'STARTED',
				processingType: 'priceData',
				processingId: '55ab8c31-022b-4608-88ba-6d138133344f',
				uploadedUrl:
					's3://hcp-f0d3380c-057b-44f3-b351-406806116fcd/DEV/priceData/in/Deutschland_0002_2026_K.xlsx',
				attemptCount: 0,
				lastErrorMessage: null,
				lastModifiedDate: 1765358339728,
				lastModifiedBy: 'system:priceData-processor',
				createdDate: 1765358331215,
				createdBy: 'pan_tomozei',
				version: 6,
				googleDriveUrl: 'https://drive.google.com/drive/folders/1zZ-Q6oT3uP91vaxeweqFehDhvCAYyIEy',
				folderName: 'Pricing_worldwide'
			}
		],
		pageable: {
			pageNumber: 0,
			pageSize: 100,
			sort: {
				empty: false,
				sorted: true,
				unsorted: false
			},
			offset: 0,
			paged: true,
			unpaged: false
		},
		last: true,
		totalElements: 4,
		totalPages: 1,
		first: true,
		size: 100,
		number: 0,
		sort: {
			empty: false,
			sorted: true,
			unsorted: false
		},
		numberOfElements: 4,
		empty: false
	};
	return await handleFetch(`${apiUrl}/pim/api/v1/movies/files/uploads?${query}`, FetchMethods.GET);
}

async function getAllTemplates() {
	return mockTemplates;
}

async function getTemplate() {
	return mockTemplate;
}

async function getAllStructures() {
	return mockStructures;
}

async function getLatestImportHistory() {
	return await handleFetch(`${apiUrl}/pim/api/v1/movies/files/uploads/latest`, FetchMethods.GET);
}

async function downloadUploadedFile(query: any) {
	return await handleFetch(
		`${apiUrl}/pim/api/v1/movies/files/download/${query}`,
		FetchMethods.GET,
		{},
		undefined,
		'blob'
	);
}

async function deleteUploadedFile(query: any) {
	return await handleFetch(
		`${apiUrl}/pim/api/v1/movies/files/download/${query}`,
		FetchMethods.DELETE
	);
}

async function getUploadProcessingLog(query: any) {
	return await handleFetch(
		`${apiUrl}/pim/api/v1/movies/files/uploads/logs?${query}`,
		FetchMethods.GET
	);
}

/**
 * Mock calls
 */

async function getTakenNames(name: any) {
	if (name == 'name1') return { name: true };
}

async function getPropertyBarCategories() {
	return await handleFetch(`/api/mock/property-bar/category`, FetchMethods.GET);
}

async function updateCategory(category: any) {
	const id: string | undefined = category.id;
	return await handleFetch(
		`/api/mock/property-bar/category/${id}`,
		FetchMethods.PUT,
		{},
		{ body: category }
	);
}

async function deleteCategory(category: any) {
	const id: string | undefined = category.id;
	return await handleFetch(`/api/mock/property-bar/category/${id}`, FetchMethods.DELETE);
}

async function getPropertiesOfPropertyBar(propertyBar: any) {
	const id: string | undefined = propertyBar.id;
	return await handleFetch(`/api/mock/property-bar/comments/${id}`, FetchMethods.GET);
}

// async function getPropertyBars(id: string) {
// 	return await handleFetch(`/api/mock/property-bar/`, FetchMethods.GET);
// }

async function getPropertyKeyOptions() {
	return await handleFetch(`/api/mock/property-bar/property-key-options/`, FetchMethods.GET);
}

async function assignPropertBarsToSelectedArticle(payload: unknown) {
	return await handleFetch(`/api/mock/property-bar/comments/assign`, FetchMethods.PUT, {}, payload);
}

async function removePropertBarsFromSelectedArticle(payload: unknown) {
	return await handleFetch(
		`/api/mock/property-bar/comments/remove`,
		FetchMethods.DELETE,
		{},
		payload
	);
}

async function getAllUsers() {
	return await handleFetch(`${apiUrl}/getAllUsers`, FetchMethods.GET);
}

async function getAllCommentsByUser(userId: any) {
	return await handleFetch(`${apiUrl}/comments/user/${userId}`, FetchMethods.GET);
}

async function handleCreateEmbeddings(userId: any) {
	return await handleFetch(`${apiUrl}/createRatingsEmbedding3?userId=${userId}`, FetchMethods.POST);
}

async function getUserEmbeddingStatus(userId: any) {
	return await handleFetch(`${apiUrl}/users/${userId}/embedding-status`, FetchMethods.GET);
}

async function findMostSimilarUsers(userId: any, limit?: number) {
	const query = limit ? `&limit=${limit}` : '';
	return await handleFetch(`${apiUrl}/similar?userId=${userId}${query}`, FetchMethods.GET);
}

async function explainUserSimilarity(userId: string, otherUserId: string) {
	return await handleFetch(
		`${apiUrl}/similar/explain?userId=${encodeURIComponent(userId)}&otherUserId=${encodeURIComponent(otherUserId)}`,
		FetchMethods.GET
	);
}

async function getmoviesByActor(actor: any) {
	return await handleFetch(`${apiUrl}/getmoviesByActor?actor=${actor}`, FetchMethods.POST);
}

async function getCommentsByMovieId(id: any) {
	return await handleFetch(`${apiUrl}/comments/movie/${id}`, FetchMethods.GET);
}

async function addCommentsByMovieId(id: any, comment: any, userId: any) {
	return await handleFetch(
		`${apiUrl}/comments/?id=${id}`,
		FetchMethods.POST,
		{},
		{
			content: comment,
			userId: userId
		}
	);
}

async function getPoster(id: any) {
	return await handleFetch(`${apiUrl}/poster/${id}`, FetchMethods.GET);
}

async function embedPoster(id: any) {
	return await handleFetch(`${apiUrl}/poster-embedding/${id}`, FetchMethods.GET);
}

async function getSavedPosters() {
	return await handleFetch(`${apiUrl}/posters`, FetchMethods.GET);
}

async function searchMovies(title: string) {
	return await handleFetch(
		`${apiUrl}/movies/search?title=${encodeURIComponent(title)}`,
		FetchMethods.GET
	);
}

async function getRecommendedMovies(movieIds: string[]) {
	const query = encodeURIComponent(movieIds.join(','));
	return await handleFetch(`${apiUrl}/movies/recommended?movieIds=${query}`, FetchMethods.GET);
}

async function getPosterSimilarity(id: any) {
	return await handleFetch(`${apiUrl}/poster-similarity/${id}`, FetchMethods.GET);
}

/**
 * Export APIs
 */

export { getProductHierarchy };

export const ArticleAPIService = {
	assignPropertBarsToSelectedArticle,
	removePropertBarsFromSelectedArticle
};

export const PropertyBarAPIService = {
	getPropertyBarCategories,
	// getPropertyBars,
	getPropertyKeyOptions,
	updateCategory,
	deleteCategory,
	getPropertiesOfPropertyBar
};

export const ImportFilesAPIService = {
	listDriveFiles,
	uploadPrices,
	getHistoryUploads,
	downloadUploadedFile,
	getLatestImportHistory,
	deleteUploadedFile,
	getUploadProcessingLog
};

export const UsersAPIService = {
	getAllUsers
};

export const CommentsAPIService = {
	getAllCommentsByUser,
	handleCreateEmbeddings,
	getUserEmbeddingStatus,
	findMostSimilarUsers,
	explainUserSimilarity
};

async function getTestUser() {
	return await handleFetch(`${apiUrl}/test-user`, FetchMethods.GET);
}

async function getTestUserMovies() {
	return await handleFetch(`${apiUrl}/test-user/movies`, FetchMethods.GET);
}

async function createTestUser(reviews: unknown[]) {
	return await handleFetch(`${apiUrl}/test-user`, FetchMethods.POST, {}, { reviews });
}

async function deleteTestUser() {
	return await handleFetch(`${apiUrl}/test-user`, FetchMethods.DELETE);
}

async function getTestUserTopUsers(movieIds: string[], limit = 10) {
	const ids = encodeURIComponent(movieIds.join(','));
	return await handleFetch(
		`${apiUrl}/test-user/top-users?movieIds=${ids}&limit=${limit}`,
		FetchMethods.GET
	);
}

export const TestUserAPIService = {
	getTestUser,
	getTestUserMovies,
	createTestUser,
	deleteTestUser,
	getTestUserTopUsers
};

export const moviesAPIService = {
	getAllMovies,
	getGenres,
	getmoviesByActor,
	getCommentsByMovieId,
	addCommentsByMovieId,
	getPoster,
	embedPoster,
	getPosterSimilarity,
	getSavedPosters,
	searchMovies,
	getRecommendedMovies
};

function editorUrl(label: string, tail: string) {
	return `${apiUrl}/knowledge/editor/${encodeURIComponent(label)}${tail}`;
}

type EditorRelation = { source: string; type: string; target: string };

async function editorNode(label: string, name: string) {
	return await handleFetch(
		editorUrl(label, `/node?name=${encodeURIComponent(name)}`),
		FetchMethods.GET
	);
}

async function editorAddRelation(label: string, relation: EditorRelation) {
	return await handleFetch(editorUrl(label, '/relations'), FetchMethods.POST, {}, relation);
}

async function editorUpdateRelation(label: string, before: EditorRelation, after: EditorRelation) {
	return await handleFetch(editorUrl(label, '/relations'), FetchMethods.PUT, {}, { before, after });
}

async function editorDeleteRelation(label: string, { source, type, target }: EditorRelation) {
	const query = new URLSearchParams({ source, type, target });
	return await handleFetch(editorUrl(label, `/relations?${query}`), FetchMethods.DELETE);
}

async function editorSetIri(label: string, name: string, iri: string) {
	return await handleFetch(editorUrl(label, '/iri'), FetchMethods.PUT, {}, { name, iri });
}

async function editorCreateEntity(label: string, name: string, type: string) {
	return await handleFetch(editorUrl(label, '/entities'), FetchMethods.POST, {}, { name, type });
}

async function editorRenameEntity(label: string, name: string, newName: string) {
	return await handleFetch(editorUrl(label, '/entities'), FetchMethods.PUT, {}, { name, newName });
}

async function editorSetMetadata(label: string, metadata: Record<string, unknown>) {
	return await handleFetch(editorUrl(label, '/metadata'), FetchMethods.PUT, {}, metadata);
}

async function editorSuggest(label: string, kind: 'relations' | 'iri' | 'metadata', name: string) {
	return await handleFetch(
		editorUrl(label, `/suggest/${kind}?name=${encodeURIComponent(name)}`),
		FetchMethods.GET
	);
}

export type MovieGraphReview = {
	userId: string;
	movieId: string;
	movieTitle: string;
	rating: number;
	reviewSummary: string;
	reviewText: string;
};

async function movieGraphReviews(name: string) {
	return await handleFetch(
		`${apiUrl}/knowledge/movies/reviews?name=${encodeURIComponent(name)}`,
		FetchMethods.GET
	);
}

async function movieGraphEditMovie(edit: {
	movieId: string;
	movieTitle?: string;
	duration?: string;
	plotSummary?: string;
}) {
	return await handleFetch(`${apiUrl}/knowledge/movies/movie`, FetchMethods.PUT, {}, edit);
}

async function movieGraphRenameGenre(name: string, newName: string) {
	return await handleFetch(
		`${apiUrl}/knowledge/movies/genre`,
		FetchMethods.PUT,
		{},
		{ name, newName }
	);
}

async function movieGraphEditReview(edit: {
	userId: string;
	movieId: string;
	rating?: number;
	reviewSummary?: string;
	reviewText?: string;
}) {
	return await handleFetch(`${apiUrl}/knowledge/movies/review`, FetchMethods.PUT, {}, edit);
}

export const KnowledgeAPIService = {
	movieGraphReviews,
	movieGraphEditMovie,
	movieGraphRenameGenre,
	movieGraphEditReview,
	editorNode,
	editorAddRelation,
	editorUpdateRelation,
	editorDeleteRelation,
	editorSetIri,
	editorCreateEntity,
	editorRenameEntity,
	editorSetMetadata,
	editorSuggest,
	suggestSections,
	suggestGraph,
	napoleonChat,
	knowledgeDelete,
	knowledgeStatus,
	knowledgeLabels,
	knowledgeClearCache,
	knowledgeGraph,
	knowledgeHierarchy,
	knowledgeNode,
	knowledgeImportCsv,
	ontologyOverview,
	ontologySave,
	ontologyPropose,
	ontologyApprove,
	ontologyReset,
	ontologyPopulate,
	knowledgeBuilds,
	knowledgeBuild,
	knowledgeBuildChunks,
	knowledgeBuildResume,
	knowledgeBuildRetryFailed,
	compareAnalyze
};

export const UsedNamesAPIService = {
	getTakenNames
};

export const PublicationAPIService = {
	getAllTemplates,
	getTemplate
};

export const StructuresAPIService = {
	getAllStructures
};

export const PerformanceAPIService = {
	runPagespeed,
	getMetric,
	getTraceList,
	getTraceSeries,
	getTrace
};

export const EarthquakeAPIService = {
	earthquakeRange,
	earthquakeDaily
};

// async function sampleRequest(body: unknown) {
// 	const headers = { 'X-Repository-Id': 'Example' };
// 	const url = new URL(`${rdfManagerUrl}/rdf-manager/api/v1/comments`);
// 	url.searchParams.append('agentId', 'john doe');
// 	url.searchParams.append('agentRole', 'manager');
// 	url.searchParams.append('graphName', 'MOVIES');

// 	return await handleFetch(url, FetchMethods.PUT, headers, body);
// }
