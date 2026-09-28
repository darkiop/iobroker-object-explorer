import { describe, it, expect } from 'vitest';
import { errorLineFromMessage } from './jsonErrorLine';

const DOC = '{\n  "a": 1\n  "b": 2\n}';

describe('errorLineFromMessage', () => {
  it('prefers an explicit line from a V8 message', () => {
    expect(errorLineFromMessage(
      `Invalid JSON: Expected ',' or '}' after property value in JSON at position 11 (line 3 column 3)`,
      DOC,
    )).toBe(3);
  });

  it('reads the SpiderMonkey wording, which has no position', () => {
    expect(errorLineFromMessage(
      'Invalid JSON: JSON.parse: expected \',\' or \'}\' after property value at line 3 column 3 of the JSON data',
      DOC,
    )).toBe(3);
  });

  it('derives the line from a bare position', () => {
    expect(errorLineFromMessage('Invalid JSON: Unexpected token " in JSON at position 11', DOC)).toBe(3);
  });

  it('counts a position on the first line as line 1', () => {
    expect(errorLineFromMessage('Unexpected token x in JSON at position 0', DOC)).toBe(1);
  });

  it('clamps a position past the end to the last line', () => {
    expect(errorLineFromMessage('Unexpected end of JSON input at position 9999', DOC)).toBe(4);
  });

  it('clamps a line past the end to the last line', () => {
    expect(errorLineFromMessage('bad at line 99 column 1', DOC)).toBe(4);
  });

  it('returns null for a message with neither', () => {
    expect(errorLineFromMessage('Save failed: Error: 500 Internal Server Error', DOC)).toBeNull();
  });

  it('returns null for no message at all', () => {
    expect(errorLineFromMessage(null, DOC)).toBeNull();
    expect(errorLineFromMessage(undefined, DOC)).toBeNull();
    expect(errorLineFromMessage('', DOC)).toBeNull();
  });

  it('ignores a line number of zero', () => {
    expect(errorLineFromMessage('bad at line 0 column 1', DOC)).toBeNull();
  });
});
