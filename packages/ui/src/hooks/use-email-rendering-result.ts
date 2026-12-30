import { useEffect, useRef, useState } from 'react';
import { applyHotReload } from '../actions/apply-hot-reload';
import {
  type EmailRenderingResult,
  renderEmailByPath,
} from '../actions/render-email-by-path';
import { isBuilding, isPreviewDevelopment } from '../app/env';
import { useEmails } from '../contexts/emails';
import { getChangedTemplates } from '../utils/plan-hot-reload-rerender';
import { useHotreload } from './use-hot-reload';

const getRenderingKey = (
  emailPath: string,
  previewPropsOverride: Record<string, unknown> | undefined,
) =>
  previewPropsOverride === undefined
    ? emailPath
    : `${emailPath}\0${JSON.stringify(previewPropsOverride)}`;

export const useEmailRenderingResult = (
  emailPath: string,
  serverEmailRenderedResult: EmailRenderingResult,
  previewPropsOverride?: Record<string, unknown>,
) => {
  const [renderingResult, setRenderingResult] = useState(
    serverEmailRenderedResult,
  );

  // Keeps the hot reload callback below rendering with the latest override
  // without re-registering the socket listener.
  const previewPropsOverrideRef = useRef(previewPropsOverride);
  previewPropsOverrideRef.current = previewPropsOverride;

  // The server render already covers the initial (path, default props) pair;
  // re-rendering is only needed when the pair changes. A key comparison keeps
  // Strict Mode's double-invoked effect from issuing a redundant render.
  const lastRenderedKey = useRef(getRenderingKey(emailPath, undefined));
  useEffect(() => {
    const key = getRenderingKey(emailPath, previewPropsOverride);
    if (key === lastRenderedKey.current) return;
    lastRenderedKey.current = key;

    let cancelled = false;
    renderEmailByPath(emailPath, false, previewPropsOverride).then((result) => {
      if (!cancelled) {
        setRenderingResult(result);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [emailPath, previewPropsOverride]);

  const { emailsDirectoryMetadata } = useEmails();

  if (!isBuilding && !isPreviewDevelopment) {
    useHotreload(async (changes) => {
      const changedTemplates = getChangedTemplates(
        changes,
        emailsDirectoryMetadata,
      );
      if (changedTemplates.length === 0) return;

      const requestedKey = lastRenderedKey.current;
      const result = await applyHotReload(
        changedTemplates,
        emailPath,
        previewPropsOverrideRef.current,
      );
      if (result && lastRenderedKey.current === requestedKey) {
        setRenderingResult(result);
      }
    });
  }

  return renderingResult;
};
