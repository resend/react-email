import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { onTestFinished } from 'vitest';
import { ToolbarProvider } from '../contexts/toolbar';
import { Toolbar } from './toolbar';

const navigation = vi.hoisted(() => ({ search: '' }));

vi.mock('next/navigation', () => ({
  usePathname: () => '/preview/welcome',
  useSearchParams: () => new URLSearchParams(navigation.search),
}));
vi.mock('../app/env', () => ({ isBuilding: false }));
vi.mock('../contexts/preview', () => ({
  usePreviewContext: () => ({
    emailPath: '/emails/welcome.tsx',
    emailSlug: 'welcome',
    renderedEmailMetadata: {
      prettyMarkup: '',
      plainText: '',
      reactMarkup: '',
      extname: 'tsx',
    },
  }),
}));
vi.mock('../hooks/use-cached-workspace-state', () => ({
  useCachedWorkspaceState: () => [undefined, () => {}],
}));
vi.mock('./toolbar/linter', () => ({
  Linter: () => null,
  useLinter: () => [[], { load: async () => [], loading: false }],
}));
vi.mock('./toolbar/spam-assassin', () => ({
  SpamAssassin: () => null,
  useSpamAssassin: () => [
    undefined,
    { load: async () => undefined, loading: false },
  ],
}));
vi.mock('./toolbar/compatibility', () => ({
  Compatibility: () => null,
  useCompatibility: () => [[], { load: async () => [], loading: false }],
}));

function renderToolbar(search = '') {
  navigation.search = search;
  const container = document.createElement('div');
  const root = createRoot(container);

  onTestFinished(() => root.unmount());
  flushSync(() => {
    root.render(
      <ToolbarProvider hasApiKey={false}>
        <Toolbar
          serverLintingRows={undefined}
          serverSpamCheckingResult={undefined}
          serverCompatibilityResults={undefined}
          serverCompatibilityClients={[]}
        />
      </ToolbarProvider>,
    );
  });

  return (name: string) =>
    container.querySelector(`button[aria-label="${name}"]`);
}

describe('<Toolbar />', () => {
  it('names the reload button', () => {
    const button = renderToolbar();

    expect(button('Reload')).not.toBeNull();
  });

  it.each([
    ['', 'false'],
    ['toolbar-panel=linter', 'true'],
  ])('names the toggle and tells whether it is open (%s)', (search, open) => {
    const button = renderToolbar(search);

    expect(button('Toggle toolbar')?.getAttribute('aria-expanded')).toBe(open);
  });
});
