import { toPlainText } from './to-plain-text';

describe('toPlainText', () => {
  describe('default behavior', () => {
    it('should skip images by default', () => {
      const html =
        '<p>Hello</p><img src="test.jpg" alt="Test Image"><p>World</p>';
      const result = toPlainText(html);

      expect(result).not.toContain('Test Image');
      expect(result).not.toContain('test.jpg');
      expect(result).toContain('Hello');
      expect(result).toContain('World');
    });

    it('should skip elements with data-skip-in-text="true"', () => {
      const html =
        '<p>Visible</p><span data-skip-in-text="true">Hidden</span><p>Also visible</p>';
      const result = toPlainText(html);

      expect(result).not.toContain('Hidden');
      expect(result).toContain('Visible');
      expect(result).toContain('Also visible');
    });

    it('should render tables as aligned rows with data-text-format="dataTable"', () => {
      const html =
        '<table data-text-format="dataTable"><tr><td>Ada</td><td>Engineer</td></tr><tr><td>Grace</td><td>Admiral</td></tr></table>';
      const result = toPlainText(html);

      const lines = result.split('\n').filter((line) => line.trim() !== '');
      expect(lines).toHaveLength(2);
      expect(lines[0]).toContain('Ada');
      expect(lines[0]).toContain('Engineer');
      expect(lines[1]).toContain('Grace');
      expect(lines[1]).toContain('Admiral');
    });

    it('puts each table cell on its own line', () => {
      const html =
        '<table><tr><th>A</th><th>B</th></tr><tr><td>C</td><td>D</td></tr></table>';

      expect(toPlainText(html)).toBe('A\nB\nC\nD');
    });

    it('separates links in adjacent table cells', () => {
      const html =
        '<table><tr>' +
        '<td><a href="https://apps.apple.com/x"><img src="i.png" alt=""></a></td>' +
        '<td><a href="https://play.google.com/x"><img src="p.png" alt=""></a></td>' +
        '</tr></table>';

      expect(toPlainText(html)).toBe(
        'https://apps.apple.com/x\nhttps://play.google.com/x',
      );
    });

    it('ignores an empty table cell before the content', () => {
      const html =
        '<table><tr><td></td><td>Left</td><td>Right</td></tr></table>';

      expect(toPlainText(html)).toBe('Left\nRight');
    });

    it('turns an empty table cell between content into a blank line', () => {
      const html =
        '<table><tr><td>Left</td><td></td><td>Right</td></tr></table>';

      expect(toPlainText(html)).toBe('Left\n\nRight');
    });

    it('should format links without brackets', () => {
      const html = '<a href="https://example.com">Click here</a>';
      const result = toPlainText(html);

      expect(result).toContain('Click here');
      expect(result).toContain('https://example.com');
      expect(result).not.toContain('[');
      expect(result).not.toContain(']');
    });

    it('should hide link href if same as text', () => {
      const html = '<a href="https://example.com">https://example.com</a>';
      const result = toPlainText(html);

      expect(result.match(/https:\/\/example\.com/g)?.length).toBe(1);
    });
  });

  describe('custom selectors', () => {
    it('should preserve default img skipping when custom selectors are provided', () => {
      const html =
        '<p>Hello</p><img src="test.jpg" alt="Test Image"><p>World</p>';
      const result = toPlainText(html, {
        selectors: [
          {
            selector: 'p',
            options: { leadingLineBreaks: 1, trailingLineBreaks: 1 },
          },
        ],
      });

      expect(result).not.toContain('Test Image');
      expect(result).not.toContain('test.jpg');
    });

    it('should preserve default data-skip-in-text behavior when custom selectors are provided', () => {
      const html = '<p>Visible</p><span data-skip-in-text="true">Hidden</span>';
      const result = toPlainText(html, {
        selectors: [
          {
            selector: 'p',
            options: { leadingLineBreaks: 1, trailingLineBreaks: 1 },
          },
        ],
      });

      expect(result).not.toContain('Hidden');
      expect(result).toContain('Visible');
    });

    it('should preserve default link formatting when custom selectors are provided', () => {
      const html = '<p>Text</p><a href="https://example.com">Click here</a>';
      const result = toPlainText(html, {
        selectors: [
          {
            selector: 'p',
            options: { leadingLineBreaks: 1, trailingLineBreaks: 1 },
          },
        ],
      });

      expect(result).toContain('Click here');
      expect(result).not.toContain('[');
      expect(result).not.toContain(']');
    });

    it('allows custom selectors to run table cells together again', () => {
      const html = '<table><tr><td>Left</td><td>Right</td></tr></table>';
      const result = toPlainText(html, {
        selectors: [{ selector: 'td', format: 'inline' }],
      });

      expect(result).toBe('LeftRight');
    });

    it('should allow custom selectors to add new behavior', () => {
      const html = '<p>Normal</p><em>Emphasized text</em>';
      const result = toPlainText(html, {
        selectors: [{ selector: 'em', format: 'skip' }],
      });

      expect(result).toContain('Normal');
      expect(result).not.toContain('Emphasized text');
    });

    it('should apply custom selectors for elements not covered by defaults', () => {
      const html = '<p>Text</p><div class="custom">Custom div</div>';
      const result = toPlainText(html, {
        selectors: [{ selector: 'div.custom', format: 'skip' }],
      });

      expect(result).toContain('Text');
      expect(result).not.toContain('Custom div');
    });
  });

  describe('repeated calls', () => {
    const html =
      '<h1>Title</h1><p>Hi <a href="https://example.com">there</a></p><ol><li>One</li><li>Two</li></ol><img src="x.png" alt="Logo">';

    it('returns the same text every time', () => {
      const first = toPlainText(html);
      toPlainText('<ul><li>Other</li></ul>');

      expect(toPlainText(html)).toBe(first);
    });

    it('returns the same text without options and with empty options', () => {
      expect(toPlainText(html)).toBe(toPlainText(html, {}));
    });

    it('does not carry custom options over to later calls', () => {
      const withDefaults = toPlainText(html);
      const withOptions = toPlainText(html, {
        selectors: [{ selector: 'h1', format: 'skip' }],
      });

      expect(withOptions).not.toBe(withDefaults);
      expect(toPlainText(html)).toBe(withDefaults);
    });
  });
});
