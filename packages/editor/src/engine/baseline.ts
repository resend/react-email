import { createElement } from 'react';
import { render } from 'react-email';

type TemplateModule = {
  default?: React.ComponentType & { PreviewProps?: object };
};

// @ts-expect-error Vite-only API, this file only runs under Vitest
const modules: Record<string, () => Promise<TemplateModule>> = import.meta.glob(
  '../../../../apps/demo/emails/**/*.tsx',
);

export const templateNames = Object.keys(modules)
  .map((path) => path.split('/emails/')[1])
  .filter((name) => !/(fonts|theme)\.tsx$/.test(name));

export async function renderTemplate(name: string) {
  const path = Object.keys(modules).find((key) => key.endsWith(name));
  const Template = (await modules[path!]()).default!;
  return render(createElement(Template, Template.PreviewProps));
}
