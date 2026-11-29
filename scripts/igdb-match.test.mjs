import test from 'node:test';
import assert from 'node:assert/strict';
import { igdbOverlay, matchIgdbGame, normalizeTitle } from './igdb-match.mjs';

const reference = { title: 'X-COM: Terror from the Deep', year: 1995 };
const dosGame = { id: 123, name: 'X-COM: Terror from the Deep', platforms: [{ name: 'DOS' }], first_release_date: 788918400, slug: 'x-com-terror-from-the-deep', cover: { image_id: 'co1234' } };

test('matches only the exact DOS title and plausible release date', () => {
  assert.equal(matchIgdbGame(reference, [dosGame])?.id, 123);
  assert.equal(matchIgdbGame(reference, [{ ...dosGame, platforms: [{ name: 'PC (Microsoft Windows)' }] }]), null);
  assert.equal(matchIgdbGame(reference, [{ ...dosGame, first_release_date: 1262304000 }]), null);
  assert.equal(matchIgdbGame(reference, [dosGame, { ...dosGame, id: 456 }]), null);
});

test('accepts punctuation variants and exact alternative names', () => {
  assert.equal(normalizeTitle('X-COM: Terror from the Deep'), normalizeTitle('X COM Terror From The Deep'));
  assert.equal(matchIgdbGame(reference, [{ ...dosGame, name: 'TFTD', alternative_names: [{ name: reference.title }] }])?.id, 123);
});

test('constructs an IGDB source and original cover URL', () => {
  assert.deepEqual(igdbOverlay({ ...dosGame, summary: 'Turn-based strategy.' }), {
    igdbId: 123,
    igdbUrl: 'https://www.igdb.com/games/x-com-terror-from-the-deep',
    description: 'Turn-based strategy.',
    cover: 'https://images.igdb.com/igdb/image/upload/t_cover_big/co1234.jpg',
    imageCredit: 'Cover image via IGDB; edition may vary.'
  });
});
