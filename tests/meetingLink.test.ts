import assert from 'node:assert/strict';
import test from 'node:test';
import { meetingLinkFor, writeMeetingLink } from '../lib/meetingLink';

test('Meeting link is canonical and ignores trailing slashes on the origin', () => {
  assert.equal(
    meetingLinkFor('8f84c358-82f2-4fe1-ae82-2fcf549e9a94', 'https://piameet.example/'),
    'https://piameet.example/room/8f84c358-82f2-4fe1-ae82-2fcf549e9a94',
  );
});

test('Successful clipboard write reports ok with the exact link', async () => {
  let written = '';
  const result = await writeMeetingLink('https://a.test/room/1', { writeText: async (text: string) => { written = text; } });
  assert.deepEqual(result, { ok: true, link: 'https://a.test/room/1' });
  assert.equal(written, 'https://a.test/room/1');
});

test('A rejected clipboard write is reported, not thrown', async () => {
  const result = await writeMeetingLink('https://a.test/room/1', {
    writeText: () => Promise.reject(new Error('Write permission denied.')),
  });
  assert.deepEqual(result, { ok: false, link: 'https://a.test/room/1', reason: 'Write permission denied.' });
});

test('A missing Clipboard API (insecure origin) is reported with the link for manual copy', async () => {
  const result = await writeMeetingLink('http://192.168.1.5/room/1', undefined);
  assert.equal(result.ok, false);
  assert.equal(result.link, 'http://192.168.1.5/room/1');
});
