// The online tutorials page (tutorial.html): a list of tutorials, or one tutorial
// chosen by the address, e.g. tutorial.html#kaftan. Light: it loads three.js and a
// recorded drape, not the whole studio.
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Player } from './Player';
import type { Replay } from './replay';
import { TUTORIALS, tutorialById } from './tutorials';
import { registerOffline } from '../web/register';
import './tutorial.css';

const REPLAY_URLS = import.meta.glob('./data/*.replay.json', { query: '?url', import: 'default', eager: true }) as Record<string, string>;
const replayUrl = (id: string) => REPLAY_URLS[`./data/${id}.replay.json`];

function useHash() {
  const [h, setH] = useState(() => location.hash.slice(1));
  useEffect(() => {
    const on = () => setH(location.hash.slice(1));
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return h;
}

function TutorialPage({ id }: { id: string }) {
  const tut = tutorialById(id)!;
  const [replay, setReplay] = useState<Replay | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setReplay(null);
    fetch(replayUrl(tut.replay))
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((r: Replay) => live && setReplay(r))
      .catch((e) => live && setError(`The 3D recording could not be loaded (${e.message}). Check the connection and try again.`));
    return () => {
      live = false;
    };
  }, [tut.replay]);
  if (error) return <p className="tut-msg">{error}</p>;
  if (!replay) return <p className="tut-msg">Loading the 3D recording…</p>;
  return <Player tutorial={tut} replay={replay} />;
}

function Index() {
  return (
    <div className="tut tut-index">
      <header className="tut-head">
        <a href="./" className="tut-back">Open the studio</a>
        <h1>Tutorials</h1>
      </header>
      <ul className="tut-list">
        {TUTORIALS.map((t) => (
          <li key={t.id}>
            <a href={`#${t.id}`} data-testid={`tutorial-${t.id}`}>
              <strong>{t.title}</strong>
              <span>{t.summary}</span>
              <em>{t.steps.length} steps · plays in 3D, no video</em>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

function App() {
  const hash = useHash();
  return tutorialById(hash) ? <TutorialPage key={hash} id={hash} /> : <Index />;
}

registerOffline();
createRoot(document.getElementById('root')!).render(<App />);
