'use client';

import Link from 'next/link';
import { use } from 'react';
import { useEmails } from '../contexts/emails';
import type { EmailsDirectory } from '../utils/get-emails-directory-metadata';
import { Button } from './button';
import CodeSnippet from './code-snippet';
import { ShellContext } from './shell';
import { Text } from './text';

const containsEmails = (directory: EmailsDirectory): boolean =>
  directory.emailFilenames.length > 0 ||
  directory.subDirectories.some(containsEmails);

interface WelcomeNextStepProps {
  emailsDirectoryName: string;
}

export const WelcomeNextStep = ({
  emailsDirectoryName,
}: WelcomeNextStepProps) => {
  const { emailsDirectoryMetadata } = useEmails();
  const { toggleSidebar } = use(ShellContext)!;

  if (!containsEmails(emailsDirectoryMetadata)) {
    return (
      <>
        <Text as="p" className="text-balance">
          To start developing your emails, you can create a{' '}
          <CodeSnippet>.jsx</CodeSnippet> or <CodeSnippet>.tsx</CodeSnippet>{' '}
          file under your <CodeSnippet>{emailsDirectoryName}</CodeSnippet>{' '}
          folder.
        </Text>
        <Button asChild className="mt-3" size="3">
          <Link href="https://react.email/docs">Check the docs</Link>
        </Button>
      </>
    );
  }

  return (
    <>
      <Text as="p" className="text-balance">
        Pick an email from the sidebar to preview it.
      </Text>
      <div className="mt-3 flex flex-wrap items-center justify-center gap-3">
        <Button className="lg:hidden" onClick={toggleSidebar} size="3">
          Browse emails
        </Button>
        <Button appearance="gradient" asChild size="3">
          <Link href="https://react.email/docs">Check the docs</Link>
        </Button>
      </div>
    </>
  );
};
