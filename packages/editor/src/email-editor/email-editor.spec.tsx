import { cleanup, render, waitFor } from '@testing-library/react';
import { pretty } from 'react-email';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EmailEditor, type EmailEditorRef } from './email-editor';

vi.mock('react-email', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-email')>();
  return { ...actual, pretty: vi.fn(actual.pretty) };
});

describe('EmailEditor ref', () => {
  afterEach(cleanup);

  it('returns the text of getEmail from getEmailText without formatting the HTML', async () => {
    const onReady = vi.fn<(ref: EmailEditorRef) => void>();
    render(
      <EmailEditor
        content="<h1>Title</h1><p>Hello <strong>world</strong></p>"
        onReady={onReady}
      />,
    );
    await waitFor(() => expect(onReady).toHaveBeenCalled());
    const [ref] = onReady.mock.calls[0];

    const text = await ref.getEmailText();
    expect(text).toContain('Hello world');
    expect(pretty).not.toHaveBeenCalled();

    expect((await ref.getEmail()).text).toBe(text);
    expect(pretty).toHaveBeenCalledTimes(1);
  });
});
