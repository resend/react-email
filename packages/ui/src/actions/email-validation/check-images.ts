'use server';

import type { IncomingMessage } from 'node:http';
import { parse } from 'node-html-parser';
import { mapInOrder } from '../../utils/map-in-order';
import {
  type CodeLocation,
  getCodeLocationFromAstElement,
} from './get-code-location-from-ast-element';
import { maxConcurrentFetches, quickFetch } from './quick-fetch';

export type ImageCheck = { passed: boolean } & (
  | {
      type: 'accessibility';
      metadata: {
        alt: string | undefined;
      };
    }
  | {
      type: 'fetch_attempt';
      metadata: {
        fetchStatusCode: number | undefined;
      };
    }
  | {
      type: 'image_size';
      metadata: {
        byteCount: number | undefined;
      };
    }
  | {
      type: 'syntax';
    }
  | {
      type: 'security';
    }
);

export interface ImageCheckingResult {
  status: 'success' | 'warning' | 'error';
  source: string;
  codeLocation: CodeLocation;
  checks: ImageCheck[];
}

const getResponseSizeInBytes = async (res: IncomingMessage) => {
  let totalBytes = 0;
  for await (const chunk of res) {
    totalBytes += chunk.byteLength;
  }
  return totalBytes;
};

export const checkImages = async (code: string, base: string) => {
  const ast = parse(code);

  const readableStream = new ReadableStream<ImageCheckingResult>({
    async start(controller) {
      const images = ast.querySelectorAll('img');
      const checkImage = async (image: (typeof images)[number]) => {
        const rawSource = image.attributes.src;
        if (!rawSource) return;

        const source = rawSource?.startsWith('/')
          ? `${base}${rawSource}`
          : rawSource;

        const result: ImageCheckingResult = {
          source: rawSource,
          codeLocation: getCodeLocationFromAstElement(image, code),
          status: 'success',
          checks: [],
        };

        const alt = image.attributes.alt;
        result.checks.push({
          passed: alt !== undefined,
          type: 'accessibility',
          metadata: {
            alt,
          },
        });
        if (alt === undefined) {
          result.status = 'warning';
        }

        if (rawSource.startsWith('/') && !rawSource.startsWith('//') && !base) {
          return result;
        }

        try {
          const url = new URL(source);
          result.checks.push({
            passed: true,
            type: 'syntax',
          });

          if (rawSource.startsWith('http://')) {
            result.checks.push({
              passed: false,
              type: 'security',
            });
            result.status = 'warning';
          } else {
            result.checks.push({
              passed: true,
              type: 'security',
            });
          }

          let res: IncomingMessage | undefined;
          try {
            res = await quickFetch(url);
            const hasSucceeded =
              res.statusCode?.toString().startsWith('2') ?? false;
            result.checks.push({
              type: 'fetch_attempt',
              passed: hasSucceeded,
              metadata: {
                fetchStatusCode: res.statusCode,
              },
            });
            if (!hasSucceeded) {
              result.status = res.statusCode?.toString().startsWith('3')
                ? 'warning'
                : 'error';
            }

            const responseSizeBytes = await getResponseSizeInBytes(res);
            result.checks.push({
              type: 'image_size',
              passed: responseSizeBytes < 1_048_576, // 1024 x 1024 bytes
              metadata: {
                byteCount: responseSizeBytes,
              },
            });
            if (responseSizeBytes > 1_048_576 && result.status !== 'error') {
              result.status = 'warning';
            }
          } catch {
            result.checks.push({
              type: 'fetch_attempt',
              passed: false,
              metadata: {
                fetchStatusCode: undefined,
              },
            });
            result.status = 'error';
          }
        } catch {
          result.checks.push({
            passed: false,
            type: 'syntax',
          });
          result.status = 'error';
        }

        return result;
      };

      for await (const result of mapInOrder(
        images,
        maxConcurrentFetches,
        checkImage,
      )) {
        if (result) controller.enqueue(result);
      }
      controller.close();
    },
  });

  return readableStream;
};
