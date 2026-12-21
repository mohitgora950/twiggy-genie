import { describe, expect, it } from 'vitest';
import { chatError, isChatLimit } from '../lib/client';

const body = (code: string, message: string) =>
  new Error(JSON.stringify({ error: { code, message } }));

describe('what the chat shows when a message fails', () => {
  it('shows the message of our own errors, never the JSON around it', () => {
    const limit = body('CHAT_LIMIT_REACHED', 'You have used all 40 chat messages for today.');
    expect(chatError(limit)).toBe('You have used all 40 chat messages for today.');
    expect(chatError(new Error('Genie is busy, try again in a minute.'))).toMatch(/^Genie is busy/);
  });

  it.each([
    ['a page from a proxy', '<html><h1>502 Bad Gateway</h1></html>'],
    ['an empty answer', ''],
    ['JSON that is not ours', '{"error":"RESOURCE_EXHAUSTED"}'],
  ])('hides %s', (_, text) => {
    expect(chatError(new Error(text))).toBe('Something went wrong. Please try again.');
  });

  it('offers another try, except when the day is over', () => {
    expect(isChatLimit(body('CHAT_LIMIT_REACHED', 'x'))).toBe(true);
    expect(isChatLimit(body('API_UNAVAILABLE', 'x'))).toBe(false);
    expect(isChatLimit(new Error('Genie is busy, try again in a minute.'))).toBe(false);
  });
});
