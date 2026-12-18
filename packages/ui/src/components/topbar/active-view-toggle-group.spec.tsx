import { renderToStaticMarkup } from 'react-dom/server';
import { Tooltip } from '../tooltip';
import { ActiveViewToggleGroup } from './active-view-toggle-group';

describe('<ActiveViewToggleGroup />', () => {
  it('lays out the preview and code items in one row', () => {
    const container = document.createElement('div');
    container.innerHTML = renderToStaticMarkup(
      <Tooltip.Provider>
        <ActiveViewToggleGroup activeView="preview" setActiveView={() => {}} />
      </Tooltip.Provider>,
    );

    const root = container.querySelector('[role="group"]');
    expect(root?.classList.contains('inline-flex')).toBe(true);
    expect(root?.classList.contains('inline-block')).toBe(false);
    expect(root?.querySelectorAll('[role="radio"]')).toHaveLength(2);
  });
});
