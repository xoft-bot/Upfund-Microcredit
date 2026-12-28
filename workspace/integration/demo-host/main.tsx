import { createRoot } from 'react-dom/client';
import { QueryClient } from '@tanstack/react-query';
import { createRouter, RouterProvider } from '@tanstack/react-router';
import { routeTree } from '../../src/routeTree.gen';
import '../../src/styles.css';

const router = createRouter({ routeTree, basepath: '/demo', context: { queryClient: new QueryClient({ defaultOptions: { queries: { staleTime: 15000 } } }) }, trailingSlash: 'always', scrollRestoration: true });
createRoot(document.getElementById('root')!).render(<><div className="demo-entry-bar"><strong>Upfund Demo · Invented records</strong><a href="/">Real workspace</a></div><RouterProvider router={router as never} /></>);
