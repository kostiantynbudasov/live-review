import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Landing } from './landing/Landing';
import { Room } from './room/Room';
import './liveblocks.config';
import './styles.css';

// Two routes, no router dependency: `/` and `/r/<room>` (SPEC §11.1).
function App() {
  const m = /^\/r\/([^/]+)\/?$/.exec(location.pathname);
  if (m) return <Room roomId={decodeURIComponent(m[1]!)} />;
  return <Landing />;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
