import { containsEmailTemplate } from './contains-email-template';
import type { EmailsDirectory } from './get-emails-directory-metadata';
import type { HotReloadChange } from './types/hot-reload-change';

export interface HotReloadRerenderPlan {
  pathToRerender: string | null;
  // Only their stale cache is dropped, not re-rendered here: eagerly rendering
  // every dependent of a shared component is what exhausts the Node heap.
  pathsToInvalidate: string[];
}

export const getChangedTemplates = (
  changes: HotReloadChange[],
  emailsDirectoryMetadata: EmailsDirectory,
): string[] => [
  ...new Set(
    changes
      .map((change) => change.filename)
      .filter((filename) =>
        containsEmailTemplate(filename, emailsDirectoryMetadata),
      ),
  ),
];

export const planHotReloadRerender = async (
  changedTemplates: string[],
  currentEmailPath: string,
  resolveEmailPathFromSlug: (slug: string) => Promise<string | undefined>,
): Promise<HotReloadRerenderPlan> => {
  let pathToRerender: string | null = null;
  const pathsToInvalidate: string[] = [];

  for (const changedTemplate of changedTemplates) {
    const pathForChangedEmail = await resolveEmailPathFromSlug(changedTemplate);
    if (!pathForChangedEmail) {
      continue;
    }

    if (pathForChangedEmail === currentEmailPath) {
      pathToRerender = pathForChangedEmail;
    } else if (!pathsToInvalidate.includes(pathForChangedEmail)) {
      pathsToInvalidate.push(pathForChangedEmail);
    }
  }

  return { pathToRerender, pathsToInvalidate };
};
