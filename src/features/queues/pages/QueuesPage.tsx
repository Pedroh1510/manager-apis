import { useSearchParams } from 'react-router-dom';
import { FOCUS_RING } from '../../../components/ui/focusRing';
import { LoadingSpinner } from '../../../components/ui/LoadingSpinner';
import { DownloadsPanel } from '../../animesfhd/components/DownloadsPanel';
import { useServerConfig } from '../../server-config/hooks/useServerConfig';
import { QueuesSummaryBlock } from '../components/QueuesSummaryBlock';
import type { QueuesApi } from '../services/types';

interface ApiTab {
	api: QueuesApi;
	label: string;
	baseUrl: string;
}

const API_TABS: readonly ApiTab[] = [
	{ api: 'mangas', label: 'Mangas', baseUrl: import.meta.env.VITE_MANGAS_API_URL },
	{ api: 'anime-rss', label: 'Anime RSS', baseUrl: import.meta.env.VITE_RSS_API_URL }
];

/** Its queue lives in our own server, so it has no bull-board. */
const ANIMESFHD_TAB = { api: 'animesfhd', label: 'AnimesFHD' } as const;

function ApiQueues({ tab }: { tab: ApiTab }) {
	const boardUrl = `${tab.baseUrl}/queues`;
	return (
		<>
			<QueuesSummaryBlock key={tab.api} api={tab.api} />

			<section className='flex min-h-[560px] flex-1 flex-col overflow-hidden rounded-lg border border-border bg-surface shadow-raised'>
				<div className='flex h-9 items-center justify-between border-b border-border px-3'>
					<span className='font-mono text-xs text-text-muted'>{boardUrl}</span>
					<a href={boardUrl} target='_blank' rel='noopener noreferrer' className={`rounded-sm text-xs text-accent hover:underline ${FOCUS_RING}`}>
						Abrir em nova aba
					</a>
				</div>
				<iframe title={`Bull Board — ${tab.label}`} src={boardUrl} className='w-full flex-1 bg-white' />
			</section>
		</>
	);
}

/**
 * Native queue counts on top, each API's own bull-board below for retries,
 * payloads and cleanup; the AnimesFHD tab, only with the integration on, shows
 * the downloads of our server. The selected tab lives in `?api=`.
 * @example <Route path='filas' element={<QueuesPage />} />
 */
export function QueuesPage() {
	const [params, setParams] = useSearchParams();
	const { data: config, isPending } = useServerConfig();
	const wanted = params.get('api');
	const tabs = config?.animesfhd === true ? [...API_TABS, ANIMESFHD_TAB] : API_TABS;
	const current = tabs.find((tab) => tab.api === wanted) ?? API_TABS[0];
	// Until the config arrives, Mangas would load its bull-board for nothing.
	const isUndecided = isPending && wanted === ANIMESFHD_TAB.api;

	return (
		<div className='mx-auto flex h-full max-w-7xl flex-col gap-4'>
			<header className='flex items-end justify-between'>
				<div>
					<h1 className='text-xl font-semibold tracking-tight text-text'>Filas</h1>
					<p className='mt-0.5 text-xs text-text-muted'>Contagem por estado e bull-board de cada API</p>
				</div>
				<div role='tablist' aria-label='API' className='inline-flex rounded-md border border-border bg-surface p-0.5'>
					{tabs.map((tab) => (
						<button
							key={tab.api}
							role='tab'
							aria-selected={!isUndecided && tab.api === current.api}
							onClick={() => setParams({ api: tab.api }, { replace: true })}
							className={`h-7 rounded-sm px-3 text-xs font-medium transition-colors ${FOCUS_RING} ${
								!isUndecided && tab.api === current.api ? 'bg-surface-raised text-text shadow-raised' : 'text-text-muted hover:text-text'
							}`}
						>
							{tab.label}
						</button>
					))}
				</div>
			</header>

			{isUndecided ? <LoadingSpinner /> : current.api === ANIMESFHD_TAB.api ? <DownloadsPanel /> : <ApiQueues tab={current} />}
		</div>
	);
}
