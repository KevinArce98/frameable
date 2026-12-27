import { StrictMode, useSyncExternalStore } from 'react';
import type { ComponentType } from 'react';
import { createRoot } from 'react-dom/client';
import 'frameable/transformer.css';
import './styles.css';

const modules = import.meta.glob<{ Example: ComponentType }>('./examples/*.tsx', { eager: true });

const examples = Object.entries(modules).map(([path, { Example }]) => ({
  name: path.replace('./examples/', '').replace('.tsx', ''),
  Example,
}));

function onHashChange(listener: () => void) {
  window.addEventListener('hashchange', listener);
  return () => window.removeEventListener('hashchange', listener);
}

function App() {
  const hash = useSyncExternalStore(onHashChange, () => location.hash.slice(1));
  const { name: current, Example } = examples.find(({ name }) => name === hash) ?? examples[0]!;
  return (
    <>
      <nav>
        <h1>Examples</h1>
        {examples.map(({ name }) => (
          <a key={name} href={`#${name}`} aria-current={name === current ? 'page' : undefined}>
            {name}
          </a>
        ))}
      </nav>
      <main>
        <Example key={current} />
      </main>
    </>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
