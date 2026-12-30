'use server';

import { planHotReloadRerender } from '../utils/plan-hot-reload-rerender';
import { getEmailPathFromSlug } from './get-email-path-from-slug';
import {
  type EmailRenderingResult,
  invalidateEmailRenderingCache,
  renderEmailByPath,
} from './render-email-by-path';

export const applyHotReload = async (
  changedTemplates: string[],
  currentEmailPath: string,
  previewPropsOverride?: Record<string, unknown>,
): Promise<EmailRenderingResult | undefined> => {
  const { pathToRerender, pathsToInvalidate } = await planHotReloadRerender(
    changedTemplates,
    currentEmailPath,
    getEmailPathFromSlug,
  );

  for (const staleEmailPath of pathsToInvalidate) {
    await invalidateEmailRenderingCache(staleEmailPath);
  }

  if (pathToRerender) {
    return renderEmailByPath(pathToRerender, true, previewPropsOverride);
  }
};
