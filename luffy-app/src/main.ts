import './styles.css';
import { Game } from './Game';

const app = document.getElementById('app');
if (!app) {
  throw new Error('Missing #app container');
}

const game = new Game(app);

// Dev-only test hooks: loaded with ?debug=1 and stripped from production builds.
if (import.meta.env.DEV) {
  if (new URLSearchParams(window.location.search).get('debug') === '1') {
    void import('./test/testHooks').then(({ installTestHooks }) => installTestHooks(game));
  }
}
