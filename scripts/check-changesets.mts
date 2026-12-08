import fs from 'node:fs';
import path from 'node:path';

const maxLength = 250;
const directory = '.changeset';

const problems: string[] = [];
for (const name of fs.readdirSync(directory)) {
  if (!name.endsWith('.md') || name === 'README.md') continue;
  const file = path.join(directory, name);
  const match = /\s*---([\s\S]*?)\n\s*---(\s*(?:\n|$)[\s\S]*)/.exec(
    fs.readFileSync(file, 'utf8'),
  );
  if (!match) {
    problems.push(`${file}: the frontmatter could not be parsed.`);
    continue;
  }
  const summary = match[2]!.trim();
  const length = [...summary].length;
  if (summary.includes('\n')) {
    problems.push(`${file}: the summary has more than one line.`);
  }
  if (length > maxLength) {
    problems.push(
      `${file}: the summary has ${length} characters, the limit is ${maxLength}.`,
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
