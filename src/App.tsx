import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from 'react-router-dom';
import { ToastProvider } from './components/ui/Toast';
import { ImportTrackerProvider } from './features/sonarr/components/ImportTrackerProvider';
import { router } from './router';

const queryClient = new QueryClient({
	defaultOptions: {
		queries: { retry: 1, staleTime: 30_000 }
	}
});

export default function App() {
	return (
		<QueryClientProvider client={queryClient}>
			<ToastProvider>
				<ImportTrackerProvider>
					<RouterProvider router={router} />
				</ImportTrackerProvider>
			</ToastProvider>
		</QueryClientProvider>
	);
}
