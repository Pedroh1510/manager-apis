import { useState, type FormEvent } from 'react';
import { Button } from '../../../components/ui/Button';
import { ErrorMessage } from '../../../components/ui/ErrorMessage';
import { Input } from '../../../components/ui/Input';
import { getApiErrorMessage } from '../../../lib/apiError';
import { useCreateNyaaName, usePreviewNyaaName } from '../hooks/useNyaaNames';
import { describeSaveError } from '../lib/saveError';
import type { NyaaNamePreview } from '../services/types';

/** Limits of the API. */
const MAX_NAME_LENGTH = 500;
const LETTER_OR_NUMBER = /[\p{L}\p{N}]/u;

function PreviewResult({ preview: { total, examples } }: { preview: NyaaNamePreview }) {
	if (total === 0) {
		return <p className='text-sm text-warning'>Nenhum lançamento com este nome até agora. Confira a escrita; se salvar, vale para os próximos.</p>;
	}
	return (
		<div className='space-y-1'>
			<p className='text-sm text-text'>{total === 1 ? '1 lançamento com este nome' : `${total} lançamentos com este nome`}</p>
			<ul className='space-y-0.5 font-mono text-xs text-text-muted'>
				{examples.map((title, index) => (
					<li key={`${index}:${title}`} className='break-words'>{title}</li>
				))}
			</ul>
		</div>
	);
}

interface NyaaNameFormProps {
	tvdbId: number;
	seriesTitle: string;
	onSaved: () => void;
}

/**
 * Types a name, previews what it catches, then saves it for the open series.
 * @example <NyaaNameForm tvdbId={123} seriesTitle='Chuhai Lips' onSaved={offerSearch} />
 */
export function NyaaNameForm({ tvdbId, seriesTitle, onSaved }: NyaaNameFormProps) {
	const [text, setText] = useState('');
	const preview = usePreviewNyaaName();
	const create = useCreateNyaaName(tvdbId);
	const name = text.trim();

	const changeText = (value: string) => {
		setText(value);
		// What is on screen must always be about the name in the field.
		preview.reset();
		create.reset();
	};
	const requestPreview = (event: FormEvent) => {
		event.preventDefault();
		create.reset();
		preview.mutate(name);
	};
	const save = () =>
		create.mutate(
			{ name, tvdbId, seriesTitle },
			{
				onSuccess: () => {
					changeText('');
					onSaved();
				}
			}
		);

	return (
		<div className='space-y-3'>
			<form onSubmit={requestPreview} className='flex items-end gap-2'>
				<label className='min-w-0 flex-1 space-y-1'>
					<span className='block text-xs text-text-muted'>Nome como aparece no Nyaa</span>
					<Input value={text} maxLength={MAX_NAME_LENGTH} disabled={create.isPending} onChange={(event) => changeText(event.target.value)} />
				</label>
				<Button type='submit' disabled={!LETTER_OR_NUMBER.test(name) || preview.isPending || create.isPending}>
					{preview.isPending ? 'Buscando…' : 'Ver prévia'}
				</Button>
			</form>
			{preview.isError && <ErrorMessage message={getApiErrorMessage(preview.error)} />}
			{preview.data && (
				<>
					<PreviewResult preview={preview.data} />
					<Button variant='primary' disabled={create.isPending} onClick={save}>
						{create.isPending ? 'Salvando…' : 'Salvar nome'}
					</Button>
				</>
			)}
			{create.isError && <ErrorMessage message={describeSaveError(create.error, tvdbId)} />}
		</div>
	);
}
