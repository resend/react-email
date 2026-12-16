import path from 'node:path';
import Image from 'next/image';
import { Heading } from '../components';
import { WelcomeNextStep } from '../components/welcome-next-step';
import { emailsDirectoryAbsolutePath } from './env';
import logo from './logo.png';

export default function Home() {
  const baseEmailsDirectoryName = path.basename(emailsDirectoryAbsolutePath);

  return (
    <div className="w-full h-full flex items-center justify-center p-8">
      <div className="-mt-10 relative max-w-lg flex flex-col items-center gap-3 text-center">
        <Image
          alt="React Email Icon"
          className="mb-8"
          height={144}
          src={logo}
          style={{
            borderRadius: 34,
            boxShadow: '0 .625rem 12.5rem 1.25rem #2B7CA080',
          }}
          width={141}
        />
        <Heading as="h2" size="6" weight="medium">
          Welcome to React Email
        </Heading>
        <WelcomeNextStep emailsDirectoryName={baseEmailsDirectoryName} />
      </div>
    </div>
  );
}
