import fs from 'node:fs';

const maxLength = 250;

const repository = process.env.GITHUB_REPOSITORY;
const pullRequestNumber = process.env.PULL_REQUEST_NUMBER;
const token = process.env.GITHUB_TOKEN;
if (!repository || !pullRequestNumber || !token) {
  throw new Error(
    'GITHUB_REPOSITORY, PULL_REQUEST_NUMBER and GITHUB_TOKEN must be set. This script is only meant to run in a GitHub workflow.',
  );
}

const changesetPaths: string[] = [];
for (let page = 1; ; page++) {
  const response = await fetch(
    `https://api.github.com/repos/${repository}/pulls/${pullRequestNumber}/files?per_page=100&page=${page}`,
    {
      headers: {
        accept: 'application/vnd.github+json',
        authorization: `Bearer ${token}`,
      },
    },
  );
  if (!response.ok) {
    throw new Error(
      `Failed to list pull request files: ${response.status} ${await response.text()}`,
    );
  }
  const files = (await response.json()) as {
    filename: string;
    status: string;
  }[];
  for (const file of files) {
    if (
      /^\.changeset\/[^/]+\.md$/.test(file.filename) &&
      file.filename !== '.changeset/README.md' &&
      file.status !== 'removed'
    ) {
      changesetPaths.push(file.filename);
    }
  }
  if (files.length < 100) break;
}

const problems: string[] = [];
for (const path of changesetPaths) {
  const content = fs.readFileSync(path, 'utf8').replaceAll('\r\n', '\n');
  const match = /\s*---([\s\S]*?)\n\s*---(\s*(?:\n|$)[\s\S]*)/.exec(content);
  if (!match) {
    problems.push(`${path}: the frontmatter could not be parsed.`);
    continue;
  }
  const summary = match[2]!.trim();
  const length = [...summary].length;
  if (summary.includes('\n')) {
    problems.push(`${path}: the summary has more than one line.`);
  }
  if (length > maxLength) {
    problems.push(
      `${path}: the summary has ${length} characters, the limit is ${maxLength}.`,
    );
  }
}

if (problems.length > 0) {
  console.error(
    `${problems.join('\n')}

A changeset summary goes into the changelog as one entry. Write one or two sentences
about what a user of the package sees, on one line of at most ${maxLength} characters.
Put implementation details, lists of affected classes or options, and caveats in the
pull request description.`,
  );
  process.exit(1);
}

console.info(`${changesetPaths.length} changeset(s) checked`);
