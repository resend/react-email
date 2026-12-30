import type { IncomingMessage } from 'node:http';
import { checkImages, type ImageCheckingResult } from './check-images';

vi.mock('./quick-fetch', () => ({
  maxConcurrentFetches: 8,
  quickFetch: vi.fn((url: URL) => {
    const mockResponses: Record<
      string,
      Pick<IncomingMessage, 'statusCode'> & AsyncIterable<Buffer>
    > = {
      'https://cdn.resend.com/brand/resend-icon-black.png': {
        statusCode: 200,
        async *[Symbol.asyncIterator]() {
          yield Buffer.alloc(24534);
        },
      },
      'https://demo.react.email/static/codepen-challengers.png': {
        statusCode: 200,
        async *[Symbol.asyncIterator]() {
          yield Buffer.alloc(111922);
        },
      },
    };

    const response = mockResponses[url.href];
    if (!response) {
      return Promise.reject(new Error(`Unexpected URL: ${url.href}`));
    }

    return Promise.resolve(response);
  }),
}));

test('checkImages()', async () => {
  const results: ImageCheckingResult[] = [];
  const html = `<div>
  <img src="https://cdn.resend.com/brand/resend-icon-black.png" />,
  <img src="/static/codepen-challengers.png" alt="codepen challenges" />,
</div>`;
  const stream = await checkImages(html, 'https://demo.react.email');
  const reader = stream.getReader();
  while (true) {
    const { done, value } = await reader.read();
    if (value) {
      results.push(value);
    }
    if (done) {
      break;
    }
  }
  expect(results).toMatchInlineSnapshot(`
    [
      {
        "checks": [
          {
            "metadata": {
              "alt": undefined,
            },
            "passed": false,
            "type": "accessibility",
          },
          {
            "passed": true,
            "type": "syntax",
          },
          {
            "passed": true,
            "type": "security",
          },
          {
            "metadata": {
              "fetchStatusCode": 200,
            },
            "passed": true,
            "type": "fetch_attempt",
          },
          {
            "metadata": {
              "byteCount": 24534,
            },
            "passed": true,
            "type": "image_size",
          },
        ],
        "codeLocation": {
          "column": 3,
          "line": 2,
        },
        "source": "https://cdn.resend.com/brand/resend-icon-black.png",
        "status": "warning",
      },
      {
        "checks": [
          {
            "metadata": {
              "alt": "codepen challenges",
            },
            "passed": true,
            "type": "accessibility",
          },
          {
            "passed": true,
            "type": "syntax",
          },
          {
            "passed": true,
            "type": "security",
          },
          {
            "metadata": {
              "fetchStatusCode": 200,
            },
            "passed": true,
            "type": "fetch_attempt",
          },
          {
            "metadata": {
              "byteCount": 111922,
            },
            "passed": true,
            "type": "image_size",
          },
        ],
        "codeLocation": {
          "column": 3,
          "line": 3,
        },
        "source": "/static/codepen-challengers.png",
        "status": "success",
      },
    ]
  `);
});

test('checkImages() with an empty base only checks root-relative sources for alt', async () => {
  const results: ImageCheckingResult[] = [];
  const html = `<div>
  <img src="/static/codepen-challengers.png" alt="codepen challenges" />,
  <img src="/static/codepen-challengers.png" />,
  <img src="https://cdn.resend.com/brand/resend-icon-black.png" alt="resend" />,
  <img src="//cdn.resend.com/brand/resend-icon-black.png" alt="resend" />,
</div>`;
  const stream = await checkImages(html, '');
  const reader = stream.getReader();
  while (true) {
    const { done, value } = await reader.read();
    if (value) {
      results.push(value);
    }
    if (done) {
      break;
    }
  }
  expect(results).toMatchInlineSnapshot(`
    [
      {
        "checks": [
          {
            "metadata": {
              "alt": "codepen challenges",
            },
            "passed": true,
            "type": "accessibility",
          },
        ],
        "codeLocation": {
          "column": 3,
          "line": 2,
        },
        "source": "/static/codepen-challengers.png",
        "status": "success",
      },
      {
        "checks": [
          {
            "metadata": {
              "alt": undefined,
            },
            "passed": false,
            "type": "accessibility",
          },
        ],
        "codeLocation": {
          "column": 3,
          "line": 3,
        },
        "source": "/static/codepen-challengers.png",
        "status": "warning",
      },
      {
        "checks": [
          {
            "metadata": {
              "alt": "resend",
            },
            "passed": true,
            "type": "accessibility",
          },
          {
            "passed": true,
            "type": "syntax",
          },
          {
            "passed": true,
            "type": "security",
          },
          {
            "metadata": {
              "fetchStatusCode": 200,
            },
            "passed": true,
            "type": "fetch_attempt",
          },
          {
            "metadata": {
              "byteCount": 24534,
            },
            "passed": true,
            "type": "image_size",
          },
        ],
        "codeLocation": {
          "column": 3,
          "line": 4,
        },
        "source": "https://cdn.resend.com/brand/resend-icon-black.png",
        "status": "success",
      },
      {
        "checks": [
          {
            "metadata": {
              "alt": "resend",
            },
            "passed": true,
            "type": "accessibility",
          },
          {
            "passed": false,
            "type": "syntax",
          },
        ],
        "codeLocation": {
          "column": 3,
          "line": 5,
        },
        "source": "//cdn.resend.com/brand/resend-icon-black.png",
        "status": "error",
      },
    ]
  `);
});
