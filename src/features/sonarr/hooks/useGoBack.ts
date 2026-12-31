import { useLocation, useNavigate } from 'react-router-dom';

/** React Router's key for the first entry of this app session: nothing in-app to go back to. */
const FIRST_ENTRY_KEY = 'default';

/**
 * Leaves a series page: back through history keeps the origin's filters and scroll; a direct link falls back to the library.
 * @example const goBack = useGoBack()
 */
export function useGoBack(): () => void {
	const navigate = useNavigate();
	const hasInAppHistory = useLocation().key !== FIRST_ENTRY_KEY;
	return () => void (hasInAppHistory ? navigate(-1) : navigate('/sonarr'));
}
