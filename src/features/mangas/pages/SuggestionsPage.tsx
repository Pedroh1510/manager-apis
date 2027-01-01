import { useSearchParams } from 'react-router-dom';
import { FOCUS_RING } from '../../../components/ui/focusRing';
import { DismissedSuggestions } from '../components/DismissedSuggestions';
import { PendingSuggestions } from '../components/PendingSuggestions';
import { usePlugins } from '../hooks/usePlugins';

const TABS = [
	{ id: 'pendentes', label: 'Pendentes', Content: PendingSuggestions },
	{ id: 'recusadas', label: 'Recusadas', Content: DismissedSuggestions }
] as const;

const PANEL_ID = 'suggestions-panel';
const tabElementId = (id: string) => `suggestions-tab-${id}`;

/**
 * Cover suggestions, pending and dismissed; the selected tab lives in `?aba=`.
 * @example <Route path='mangas/sugestoes' element={<SuggestionsPage />} />
 */
export function SuggestionsPage() {
	const [params, setParams] = useSearchParams();
	const current = TABS.find(({ id }) => id === params.get('aba')) ?? TABS[0];
	const { data: plugins } = usePlugins();
	const pluginName = (id: string) => plugins?.find((plugin) => plugin?.id === id)?.name || id;
	const isConnectorOff = (id: string) => plugins?.find((plugin) => plugin?.id === id)?.enabled === false;

	return (
		<div className='mx-auto max-w-4xl'>
			<header className='mb-5 flex flex-wrap items-end justify-between gap-3'>
				<div>
					<h1 className='text-xl font-semibold tracking-tight text-text'>Sugestões</h1>
					<p className='mt-0.5 text-xs text-text-muted'>Conectores faltantes encontrados pela semelhança da capa</p>
				</div>
				<div role='tablist' aria-label='Estado' className='inline-flex rounded-md border border-border bg-surface p-0.5'>
					{TABS.map(({ id, label }) => (
						<button
							key={id}
							id={tabElementId(id)}
							type='button'
							role='tab'
							aria-selected={id === current.id}
							aria-controls={PANEL_ID}
							onClick={() => setParams({ aba: id }, { replace: true })}
							className={`h-7 rounded-sm px-3 text-xs font-medium transition-colors ${FOCUS_RING} ${
								id === current.id ? 'bg-surface-raised text-text shadow-raised' : 'text-text-muted hover:text-text'
							}`}
						>
							{label}
						</button>
					))}
				</div>
			</header>
			<div role='tabpanel' id={PANEL_ID} aria-labelledby={tabElementId(current.id)}>
				<current.Content pluginName={pluginName} isConnectorOff={isConnectorOff} />
			</div>
		</div>
	);
}
