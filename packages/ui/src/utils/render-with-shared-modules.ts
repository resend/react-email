import { build, type Plugin } from 'esbuild';
import type React from 'react';
import type { render } from 'react-email';
import { inlineCssLoader } from './esbuild/inline-css-loader';
import { renderingUtilitiesExporter } from './esbuild/renderring-utilities-exporter';
import { isErr } from './result';
import { runBundledCode } from './run-bundled-code';
import {
  createSharedModulesContext,
  getHtmlUtilities,
  getSharedBundle,
  sharedModulesPlugin,
} from './shared-modules';
import type { EmailTemplate } from './types/email-template';

interface TemplateModule {
  default: EmailTemplate;
  render: typeof render;
  reactEmailCreateReactElement: typeof React.createElement;
}

const bundleTemplate = async (
  emailPath: string,
  jsxRuntimePath: string,
  plugins: Plugin[],
) => {
  let sharedBundle = await getSharedBundle();
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const missingPaths = new Set<string>();
    let renderModulePath: string | undefined;
    const { outputFiles } = await build({
      bundle: true,
      entryPoints: [emailPath],
      plugins: [
        inlineCssLoader(),
        renderingUtilitiesExporter([emailPath], (modulePath) => {
          renderModulePath = modulePath;
        }),
        ...plugins,
        sharedModulesPlugin(sharedBundle, missingPaths),
      ],
      platform: 'node',
      write: false,
      jsxDev: true,
      jsxImportSource: jsxRuntimePath,
      format: 'esm',
      jsx: 'automatic',
      logLevel: 'silent',
      loader: { '.js': 'jsx' },
      outdir: 'stdout',
    });
    const code = outputFiles[0]!.text;
    if (sharedBundle.formats.size === 0) {
      const prepareSharing = () => {
        void getSharedBundle(missingPaths, plugins).catch(() => undefined);
        if (renderModulePath) {
          void getHtmlUtilities(renderModulePath, plugins);
        }
      };
      return {
        code,
        renderModulePath: undefined,
        sharedBundle,
        prepareSharing,
      };
    }
    if (missingPaths.size === 0) {
      return { code, renderModulePath, sharedBundle };
    }
    sharedBundle = await getSharedBundle(missingPaths, plugins);
  }
  throw new Error(`Could not share the modules used by ${emailPath}`);
};

export const renderWithSharedModules = async (
  emailPath: string,
  jsxRuntimePath: string,
  plugins: Plugin[],
  previewPropsOverride: Record<string, unknown> | undefined,
) => {
  const timeBeforeBundled = performance.now();
  const { code, renderModulePath, sharedBundle, prepareSharing } =
    await bundleTemplate(emailPath, jsxRuntimePath, plugins);
  const { context, resolveModule } = createSharedModulesContext(
    emailPath,
    sharedBundle,
  );
  const running = await runBundledCode(code, emailPath, context, resolveModule);
  if (isErr(running)) throw running.error;
  const template = running.value as TemplateModule;
  const htmlUtilities = renderModulePath
    ? await getHtmlUtilities(renderModulePath, plugins)
    : undefined;
  const timeBeforeRendered = performance.now();

  const previewProps =
    previewPropsOverride ?? template.default.PreviewProps ?? {};
  const element = template.reactEmailCreateReactElement(
    template.default as React.FunctionComponent,
    previewProps,
  );
  const markup = await template.render(element, { pretty: false });

  const rendered = {
    previewProps,
    markup,
    prettyMarkup: htmlUtilities
      ? await htmlUtilities.pretty(markup)
      : await template.render(element, { pretty: true }),
    plainText: htmlUtilities
      ? htmlUtilities.toPlainText(markup)
      : await template.render(element, { plainText: true }),
    millisecondsToBundled: timeBeforeRendered - timeBeforeBundled,
    millisecondsToRendered: performance.now() - timeBeforeRendered,
  };
  prepareSharing?.();
  return rendered;
};
