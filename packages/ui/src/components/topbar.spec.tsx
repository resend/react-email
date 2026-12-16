import { renderToStaticMarkup } from 'react-dom/server';
import { ShellContext } from './shell';
import { Topbar } from './topbar';
import { ActiveViewToggleGroup } from './topbar/active-view-toggle-group';
import { EmulatedDarkModeToggle } from './topbar/emulated-dark-mode-toggle';
import { ViewSizeControls } from './topbar/view-size-controls';

describe('<Topbar />', () => {
  it('names every icon-only control', () => {
    const container = document.createElement('div');
    container.innerHTML = renderToStaticMarkup(
      <ShellContext.Provider
        value={{ sidebarToggled: true, toggleSidebar: () => {} }}
      >
        <Topbar emailTitle="welcome.tsx">
          <EmulatedDarkModeToggle enabled={false} onChange={() => {}} />
          <ViewSizeControls
            minHeight={352}
            minWidth={220}
            setViewHeight={() => {}}
            setViewWidth={() => {}}
            viewHeight={600}
            viewWidth={1024}
          />
          <ActiveViewToggleGroup
            activeView="preview"
            setActiveView={() => {}}
          />
        </Topbar>
      </ShellContext.Provider>,
    );

    const names = [...container.querySelectorAll('button, [role="radio"]')].map(
      (control) =>
        control.getAttribute('aria-label') ?? control.textContent?.trim(),
    );

    expect(names).toEqual([
      'Toggle sidebar',
      'Emulate dark mode',
      'Desktop',
      'Mobile',
      'View presets',
      'Preview',
      'Code',
    ]);
  });
});
