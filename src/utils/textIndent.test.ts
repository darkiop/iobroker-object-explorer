import { describe, it, expect } from 'vitest';
import { INDENT, indentEdit, dedentEdit, newlineEdit, applyEdit } from './textIndent';

describe('indentEdit', () => {
  it('inserts a full indent at the line start', () => {
    const e = indentEdit('abc', 0, 0)!;
    expect(applyEdit('abc', e)).toBe('  abc');
    expect([e.selStart, e.selEnd]).toEqual([2, 2]);
  });

  it('pads to the next tab stop from an odd column', () => {
    const e = indentEdit('abc', 1, 1)!;
    expect(applyEdit('abc', e)).toBe('a bc');
    expect([e.selStart, e.selEnd]).toEqual([2, 2]);
  });

  it('counts the column from the line start, not the document start', () => {
    const e = indentEdit('ab\nc', 3, 3)!; // col 0 on line 2
    expect(applyEdit('ab\nc', e)).toBe('ab\n  c');
  });

  it('replaces a selection inside one line, padding from the selection start', () => {
    const e = indentEdit('abcd', 1, 3)!;
    expect(applyEdit('abcd', e)).toBe('a d');
    expect([e.selStart, e.selEnd]).toEqual([2, 2]);
  });

  it('replaces a selection inside one line with a full level from an even column', () => {
    const e = indentEdit('abcd', 2, 3)!;
    expect(applyEdit('abcd', e)).toBe('ab  d');
    expect([e.selStart, e.selEnd]).toEqual([4, 4]);
  });

  it('indents every line of a multi-line selection', () => {
    const v = 'a\nb\nc';
    const e = indentEdit(v, 0, 3)!;
    expect(applyEdit(v, e)).toBe('  a\n  b\nc');
  });

  it('shifts the selection by what each line gained', () => {
    const v = 'a\nb';
    const e = indentEdit(v, 1, 3)!;
    expect(applyEdit(v, e)).toBe('  a\n  b');
    expect([e.selStart, e.selEnd]).toEqual([3, 7]);
  });

  it('leaves blank lines alone', () => {
    const v = 'a\n\nb';
    const e = indentEdit(v, 0, 4)!;
    expect(applyEdit(v, e)).toBe('  a\n\n  b');
  });

  it('excludes the line after a selection that ends on a line break', () => {
    const v = 'a\nb';
    const e = indentEdit(v, 0, 2)!;
    expect(applyEdit(v, e)).toBe('  a\nb');
  });
});

describe('dedentEdit', () => {
  it('removes one indent from the cursor line', () => {
    const e = dedentEdit('    abc', 6, 6)!;
    expect(applyEdit('    abc', e)).toBe('  abc');
    expect([e.selStart, e.selEnd]).toEqual([4, 4]);
  });

  it('removes a partial indent of one space', () => {
    const e = dedentEdit(' abc', 4, 4)!;
    expect(applyEdit(' abc', e)).toBe('abc');
  });

  it('removes a single tab', () => {
    const e = dedentEdit('\tabc', 2, 2)!;
    expect(applyEdit('\tabc', e)).toBe('abc');
  });

  it('dedents every line of a multi-line selection', () => {
    const v = '  a\n    b\nc';
    const e = dedentEdit(v, 0, 9)!;
    expect(applyEdit(v, e)).toBe('a\n  b\nc');
  });

  it('never moves the cursor left of the line start', () => {
    const e = dedentEdit('  ab', 1, 1)!;
    expect(applyEdit('  ab', e)).toBe('ab');
    expect([e.selStart, e.selEnd]).toEqual([0, 0]);
  });

  it('returns null when there is nothing to remove', () => {
    expect(dedentEdit('abc', 2, 2)).toBeNull();
    expect(dedentEdit('a\nb', 0, 3)).toBeNull();
  });
});

describe('newlineEdit', () => {
  it('carries the current line indent over', () => {
    const v = '  "a": 1';
    const e = newlineEdit(v, 8, 8);
    expect(applyEdit(v, e)).toBe('  "a": 1\n  ');
    expect([e.selStart, e.selEnd]).toEqual([11, 11]);
  });

  it('adds one level after an opening brace', () => {
    const v = '{';
    const e = newlineEdit(v, 1, 1);
    expect(applyEdit(v, e)).toBe('{\n  ');
    expect([e.selStart, e.selEnd]).toEqual([4, 4]);
  });

  it('adds one level after an opening bracket, keeping the line indent', () => {
    const v = '  "a": [';
    const e = newlineEdit(v, 8, 8);
    expect(applyEdit(v, e)).toBe('  "a": [\n    ');
  });

  it('puts a closing brace on its own line when typed between the pair', () => {
    const v = '{}';
    const e = newlineEdit(v, 1, 1);
    expect(applyEdit(v, e)).toBe('{\n  \n}');
    expect([e.selStart, e.selEnd]).toEqual([4, 4]);
  });

  it('keeps the outer indent for the closing line', () => {
    const v = '  "a": {}';
    const e = newlineEdit(v, 8, 8);
    expect(applyEdit(v, e)).toBe('  "a": {\n    \n  }');
  });

  it('only opens the pair when the brace follows directly', () => {
    const v = '{ }';
    const e = newlineEdit(v, 1, 1);
    expect(applyEdit(v, e)).toBe('{\n   }');
  });

  it('replaces the selection before indenting', () => {
    const v = '  ab';
    const e = newlineEdit(v, 2, 4);
    expect(applyEdit(v, e)).toBe('  \n  ');
  });

  it('ignores trailing whitespace when looking for the opening brace', () => {
    const v = '{  ';
    const e = newlineEdit(v, 3, 3);
    expect(applyEdit(v, e)).toBe('{  \n  ');
  });

  it('uses the leading whitespace before the cursor, not the whole line', () => {
    const v = '    x';
    const e = newlineEdit(v, 2, 2);
    expect(applyEdit(v, e)).toBe('  \n    x');
  });
});

describe('INDENT', () => {
  it('matches the two-space serialization of the editor', () => {
    expect(INDENT).toBe('  ');
  });
});
