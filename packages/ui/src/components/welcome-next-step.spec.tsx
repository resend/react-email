import { renderToStaticMarkup } from 'react-dom/server';
import { EmailsProvider } from '../contexts/emails';
import type { EmailsDirectory } from '../utils/get-emails-directory-metadata';
import { ShellContext } from './shell';
import { WelcomeNextStep } from './welcome-next-step';

const render = (emailsDirectoryMetadata: EmailsDirectory) => {
  const container = document.createElement('div');
  container.innerHTML = renderToStaticMarkup(
    <ShellContext.Provider
      value={{ sidebarToggled: true, toggleSidebar: () => {} }}
    >
      <EmailsProvider initialEmailsDirectoryMetadata={emailsDirectoryMetadata}>
        <WelcomeNextStep emailsDirectoryName="emails" />
      </EmailsProvider>
    </ShellContext.Provider>,
  );
  return container;
};

const directory = (
  overrides: Partial<EmailsDirectory> = {},
): EmailsDirectory => ({
  absolutePath: '/project/emails',
  relativePath: '',
  directoryName: 'emails',
  emailFilenames: [],
  subDirectories: [],
  ...overrides,
});

describe('<WelcomeNextStep />', () => {
  it('explains how to add the first email when there are none', () => {
    const container = render(directory());

    expect(container.textContent).toContain(
      'To start developing your emails, you can create a',
    );
    expect(container.querySelector('br')).toBeNull();
    expect(container.textContent).not.toContain('Browse emails');
  });

  it('points to the email list when emails exist in a subfolder', () => {
    const container = render(
      directory({
        subDirectories: [
          directory({
            absolutePath: '/project/emails/auth',
            relativePath: 'auth',
            directoryName: 'auth',
            emailFilenames: ['welcome'],
          }),
        ],
      }),
    );

    expect(container.textContent).toContain(
      'Pick an email from the sidebar to preview it.',
    );
    const browse = [...container.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === 'Browse emails',
    );
    expect(browse?.classList.contains('lg:hidden')).toBe(true);
  });
});
