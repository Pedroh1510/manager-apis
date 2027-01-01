import { useQuery } from '@tanstack/react-query';
import { getApiErrorMessage } from '../../../lib/apiError';
import { fetchPendingMigrations, type Migration } from '../services/api';

const PENDING_KEY = ['mangas', 'migrations', 'pending'] as const;

function MigrationList({ migrations }: { migrations: Migration[] }) {
	return (
		<ul className='divide-y divide-border rounded-md border border-border bg-surface'>
			{migrations.map((migration) => (
				<li key={migration.name} className='px-3 py-1.5 font-mono text-xs text-text'>
					{migration.name}
				</li>
			))}
		</ul>
	);
}

/**
 * Pending manager-mangas migrations. Read only: manager-mangas applies them when it starts.
 * @example <MigrationsSection />
 */
export function MigrationsSection() {
	const pending = useQuery({ queryKey: PENDING_KEY, queryFn: fetchPendingMigrations, retry: false });

	const migrations = pending.data ?? [];
	return (
		<div>
			<h3 className='mb-2 text-[11px] font-medium uppercase tracking-wider text-text-subtle'>Migrations</h3>
			{pending.isLoading && <p className='text-xs text-text-muted'>Verificando migrations…</p>}
			{pending.isError && (
				<p className='rounded-md bg-danger-bg px-3 py-2 text-xs text-danger'>
					Não foi possível listar as migrations: {getApiErrorMessage(pending.error)}
				</p>
			)}
			{pending.isSuccess && migrations.length === 0 && <p className='text-xs text-success'>Nenhuma migration pendente</p>}
			{migrations.length > 0 && <MigrationList migrations={migrations} />}
		</div>
	);
}
