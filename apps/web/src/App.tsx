import { RouterProvider, createBrowserRouter } from 'react-router';
import { PreferenceEffects } from './app/PreferenceEffects';
import { routes } from './app/router';

const router = createBrowserRouter(routes);

export default function App() {
  return (
    <>
      <PreferenceEffects />
      <RouterProvider router={router} />
    </>
  );
}
