import {
  getClassesInCss,
  removeUnusedClassRules,
} from './remove-unused-class-rules.js';

const keepOnly =
  (...classes: string[]) =>
  (className: string) =>
    classes.includes(className);

describe('getClassesInCss()', () => {
  it('decodes escaped class names', () => {
    expect(
      getClassesInCss(
        String.raw`.sm\:p-4{} .w-1\/2{} .\32xl{} .\[color\:\#fff\]{} .é{}`,
      ),
    ).toEqual(new Set(['sm:p-4', 'w-1/2', '2xl', '[color:#fff]', 'é']));
  });

  it('finds classes inside at-rules but not inside rule bodies', () => {
    expect(
      getClassesInCss(
        '@layer utilities { @media print { .a { &:is(.b *) { color: red } } } .c.d > p {} }',
      ),
    ).toEqual(new Set(['a', 'c', 'd']));
  });
});

describe('removeUnusedClassRules()', () => {
  it('drops the rules of unused classes and leaves the rest untouched', () => {
    expect(
      removeUnusedClassRules(
        '@layer theme { :root { --a: 1; } }\n@layer utilities { .a { color: red; } .b { color: blue; @media print { color: black; } } .c { top: 0; } }',
        keepOnly('a', 'c'),
      ),
    ).toBe(
      '@layer theme { :root { --a: 1; } }\n@layer utilities { .a { color: red; } .c { top: 0; } }',
    );
  });

  it('keeps a rule when any of its classes is used', () => {
    const css = '.a.b { color: red; } .c, .a { color: blue; }';
    expect(removeUnusedClassRules(css, keepOnly('a'))).toBe(css);
  });

  it('does not keep a group or peer rule for its marker class', () => {
    expect(
      removeUnusedClassRules(
        String.raw`:is(:where(.group\/a):hover .group-hover\/a\:p-4) { top: 0; } :is(:where(.peer):hover ~ .peer-hover\:p-4) { top: 1px; } .group { top: 2px; }`,
        keepOnly('group', 'group/a', 'peer', 'peer-hover:p-4'),
      ),
    ).toBe(
      String.raw` :is(:where(.peer):hover ~ .peer-hover\:p-4) { top: 1px; } .group { top: 2px; }`,
    );
  });

  it('is not confused by braces in strings, comments, escapes or parentheses', () => {
    expect(
      removeUnusedClassRules(
        String.raw`/* .x { */ .a { content: "}"; } .b\{ { content: '\'}'; background: url(data:;{}) } .c { color: red; }`,
        keepOnly('a', 'c'),
      ),
    ).toBe('/* .x { */ .a { content: "}"; } .c { color: red; }');
  });

  it('looks inside at-rules that follow a comment', () => {
    expect(
      removeUnusedClassRules(
        '/* one */ /* two */ @media print { /* three */ .a { top: 0; } .b { top: 1px; } }',
        keepOnly('b'),
      ),
    ).toBe('/* one */ /* two */ @media print { /* three */ .b { top: 1px; } }');
  });

  it('keeps at-rules, statements and decimal keyframe selectors', () => {
    const css =
      '@import "a.css"; @property --x { syntax: "*"; } @keyframes spin { 12.5% { top: 0; } to { top: 1px; } }';
    expect(removeUnusedClassRules(css, keepOnly())).toBe(css);
  });
});
