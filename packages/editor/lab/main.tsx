import type { JSONContent } from '@tiptap/core';
import { StrictMode, useCallback, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { EmailLab } from './email';
import { FIXTURES, type FixtureName, localizeAssets } from './fixtures';
import { LegacyLab } from './legacy';
import './lab.css';

const params = new URLSearchParams(window.location.search);
const mode = params.get('model') === 'legacy' ? 'legacy' : 'email';
const fixture = (params.get('doc') ?? 'cart') as FixtureName;
const sharedFixture = params.get('fixture');

let templates: string[] = [];

async function loadSharedFixture() {
  templates = await fetch('/bench-fixtures/index')
    .then((response) => (response.ok ? response.json() : []))
    .catch(() => []);
  if (!sharedFixture) return;
  const response = await fetch(`/bench-fixtures/${sharedFixture}.json`);
  window.__labLoad = localizeAssets(await response.json());
}

function navigate(next: Record<string, string>) {
  const search = new URLSearchParams(window.location.search);
  for (const [key, value] of Object.entries(next)) search.set(key, value);
  window.location.search = search.toString();
}

function Preview({ html }: { html: string }) {
  const [tab, setTab] = useState<'preview' | 'html' | 'json'>('preview');
  const [device, setDevice] = useState<'desktop' | 'mobile'>('desktop');
  const source =
    tab === 'html'
      ? html
      : tab === 'json'
        ? JSON.stringify(window.__lab?.editor.getJSON() ?? null, null, 2)
        : '';
  return (
    <>
      <div className="lab-preview-title">
        <span>Sent email</span>
        <div className="lab-switch small">
          {(['preview', 'html', 'json'] as const).map((name) => (
            <button
              key={name}
              type="button"
              className={tab === name ? 'on' : ''}
              onClick={() => setTab(name)}
            >
              {name === 'preview' ? 'Preview' : name.toUpperCase()}
            </button>
          ))}
        </div>
        {tab === 'preview' ? (
          <div className="lab-switch small">
            {(['desktop', 'mobile'] as const).map((name) => (
              <button
                key={name}
                type="button"
                className={device === name ? 'on' : ''}
                onClick={() => setDevice(name)}
              >
                {name === 'desktop' ? 'Desktop' : 'Mobile'}
              </button>
            ))}
          </div>
        ) : null}
      </div>
      {tab === 'preview' ? (
        <div className={`lab-preview-device ${device}`}>
          <iframe
            title="Sent email"
            className="lab-preview-frame"
            srcDoc={html}
            sandbox="allow-same-origin"
          />
        </div>
      ) : (
        <pre className="lab-source">{source}</pre>
      )}
    </>
  );
}

function App() {
  const content = useMemo<JSONContent>(
    () => window.__labLoad ?? (FIXTURES[fixture] ?? FIXTURES.cart)(),
    [],
  );
  const [html, setHtml] = useState('');
  const pending = useRef<number>(0);
  const onHtml = useCallback((next: string) => {
    cancelAnimationFrame(pending.current);
    pending.current = requestAnimationFrame(() => setHtml(next));
  }, []);
  const showPreview = params.get('preview') !== '0';

  return (
    <div className="lab">
      <header className="lab-header">
        <strong>Editor lab</strong>
        <div className="lab-switch">
          <button
            type="button"
            className={mode === 'legacy' ? 'on' : ''}
            onClick={() => navigate({ model: 'legacy' })}
          >
            Current editor
          </button>
          <button
            type="button"
            className={mode === 'email' ? 'on' : ''}
            onClick={() => navigate({ model: 'email' })}
          >
            Email-native model
          </button>
        </div>
        <select
          value={sharedFixture ? `template:${sharedFixture}` : fixture}
          onChange={(event) => {
            const value = event.target.value;
            if (value.startsWith('template:')) {
              navigate({ fixture: value.slice('template:'.length) });
              return;
            }
            const search = new URLSearchParams(window.location.search);
            search.delete('fixture');
            search.set('doc', value);
            window.location.search = search.toString();
          }}
        >
          <optgroup label="Examples">
            <option value="cart">Abandoned cart</option>
            <option value="large">Large (843 KB)</option>
            <option value="deep">Deep (1,001 levels)</option>
            <option value="blank">Blank</option>
          </optgroup>
          {templates.length ? (
            <optgroup label="Templates">
              {templates.map((name) => (
                <option key={name} value={`template:${name}`}>
                  {name}
                </option>
              ))}
            </optgroup>
          ) : null}
        </select>
        <button
          type="button"
          onClick={() => navigate({ preview: showPreview ? '0' : '1' })}
        >
          {showPreview ? 'Hide' : 'Show'} sent email
        </button>
      </header>
      <main className={showPreview ? 'lab-main with-preview' : 'lab-main'}>
        {mode === 'legacy' ? (
          <LegacyLab
            content={content}
            onHtml={showPreview ? onHtml : undefined}
          />
        ) : (
          <EmailLab
            content={content}
            onHtml={showPreview ? onHtml : undefined}
          />
        )}
        {showPreview ? (
          <section className="lab-preview">
            <Preview html={html} />
          </section>
        ) : null}
      </main>
    </div>
  );
}

loadSharedFixture().then(() => {
  window.__t0 = performance.now();
  createRoot(document.getElementById('root')!).render(
    params.get('strict') === '1' ? (
      <StrictMode>
        <App />
      </StrictMode>
    ) : (
      <App />
    ),
  );
});
