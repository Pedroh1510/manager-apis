import axios, { type AxiosInstance, type AxiosResponse } from 'axios';

/**
 * Every API here answers JSON. An HTML 200 means the request fell through to an SPA fallback
 * (e.g. VITE_RSS_API_URL unset), so it becomes an error instead of a string that crashes a
 * component expecting an array.
 */
function rejectHtmlResponse(response: AxiosResponse): AxiosResponse {
	const contentType = String(response.headers['content-type'] ?? '');
	if (!contentType.includes('text/html')) return response;
	const url = `${response.config.baseURL ?? ''}${response.config.url ?? ''}`;
	throw new Error(
		`resposta HTML em vez de JSON em ${url}: confira a URL da API no .env`
	);
}

function createJsonClient(baseURL: string | undefined): AxiosInstance {
	const client = axios.create({
		baseURL,
		timeout: 60000,
		headers: {
			'Content-Type': 'application/json',
			'User-Agent':
				'Mozilla/5.0 (X11; Ubuntu; Linux x86_64; rv:159.0) Gecko/20100101 Firefox/159.0'
		}
	});
	client.interceptors.response.use(rejectHtmlResponse);
	return client;
}

export const rssHttp = createJsonClient(import.meta.env.VITE_RSS_API_URL);

export const mangasHttp = createJsonClient(import.meta.env.VITE_MANGAS_API_URL);

/** The Express server in server/, same origin as the SPA (Vite proxies /api in dev). */
export const serverHttp = createJsonClient('/api');
