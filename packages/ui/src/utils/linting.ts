import { checkImages } from '../actions/email-validation/check-images';
import { checkLinks } from '../actions/email-validation/check-links';
import type { LintingRow } from '../components/toolbar/linter';
import { loadStream } from './load-stream';

export interface LintingSource<T> {
  getStream(): Promise<ReadableStream<T>>;
  mapValue(value: NoInfer<T>): LintingRow | undefined;
}

function createSource<T>(source: LintingSource<T>): LintingSource<T> {
  return source;
}

export function getLintingSources(
  markup: string,

  urlBase: string,
): LintingSource<unknown>[] {
  return [
    createSource({
      getStream() {
        return checkImages(markup, urlBase);
      },
      mapValue(result) {
        if (result && result.status !== 'success') {
          return {
            result: result,
            source: 'image',
          };
        }
      },
    }),
    createSource({
      getStream() {
        return checkLinks(markup);
      },
      mapValue(result) {
        if (result && result.status !== 'success') {
          return {
            result: result,
            source: 'link',
          };
        }
      },
    }),
  ];
}

export async function* loadLintingRowsFrom(sources: LintingSource<unknown>[]) {
  const streams = sources.map((source) => source.getStream());
  for (const stream of streams) {
    stream.catch(() => undefined);
  }
  for (const [index, source] of sources.entries()) {
    const stream = await streams[index]!;
    for await (const value of loadStream(stream)) {
      const row = source.mapValue(value);
      if (row) {
        yield row;
      }
    }
  }
}
