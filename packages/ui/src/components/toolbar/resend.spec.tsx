import { renderToStaticMarkup } from 'react-dom/server';
import { EmailsProvider } from '../../contexts/emails';
import { ResendIntegration } from './resend';

const env = vi.hoisted(() => ({
  isBuilding: false,
  isPreviewDevelopment: true,
}));

vi.mock('../../app/env', () => env);
vi.mock('../../actions/export-single-template', () => ({
  exportSingleTemplate: vi.fn(),
}));
vi.mock('../../actions/render-email-by-path', () => ({
  renderEmailByPath: vi.fn(),
}));

const buttonsWhen = (isBuilding: boolean) => {
  env.isBuilding = isBuilding;
  const container = document.createElement('div');
  container.innerHTML = renderToStaticMarkup(
    <EmailsProvider
      initialEmailsDirectoryMetadata={{
        absolutePath: '/project/emails',
        relativePath: '',
        directoryName: 'emails',
        emailFilenames: ['welcome'],
        subDirectories: [],
      }}
    >
      <ResendIntegration emailSlug="welcome" htmlMarkup="" />
    </EmailsProvider>,
  );
  return [...container.querySelectorAll('button')].map((button) =>
    button.textContent?.trim(),
  );
};

describe('<ResendIntegration />', () => {
  it('offers the bulk upload in email dev', () => {
    expect(buttonsWhen(false)).toEqual(['Upload', 'Bulk Upload']);
  });

  it('leaves out the bulk upload in a built preview app', () => {
    expect(buttonsWhen(true)).toEqual(['Upload']);
  });
});
