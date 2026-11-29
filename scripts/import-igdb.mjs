import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { root } from './bundle.mjs';
import { igdbOverlay, matchIgdbGame } from './igdb-match.mjs';

const localCredentials = JSON.parse(await readFile(join(root, '.local/igdb-credentials.json'), 'utf8').catch(() => '{}'));
const clientId = (process.env.IGDB_CLIENT_ID || localCredentials.clientId)?.trim();
const clientSecret = (process.env.IGDB_CLIENT_SECRET || localCredentials.clientSecret)?.trim();
if (!clientId || !clientSecret) {
  throw new Error('Set IGDB_CLIENT_ID and IGDB_CLIENT_SECRET, or create ignored .local/igdb-credentials.json with clientId and clientSecret. Keep the secret out of Git and the browser.');
}

const limitOption = process.argv.find(value => value.startsWith('--limit='));
const maxNew = limitOption ? Number(limitOption.slice(8)) : Infinity;
if (limitOption && !(maxNew > 0 && Number.isInteger(maxNew))) throw new Error('Use --limit=<positive integer>.');
const retry = process.argv.includes('--retry');
const sourcePath = join(root, 'src/wikidata-games.json');
const outputPath = join(root, 'src/igdb-games.json');
const reviewPath = join(root, '.local/igdb-review.json');
const references = JSON.parse(await readFile(sourcePath, 'utf8'));
const overlays = JSON.parse(await readFile(outputPath, 'utf8'));
const reviewed = JSON.parse(await readFile(reviewPath, 'utf8').catch(() => '{}'));
const pending = references.filter(game => !overlays[game.id] && (retry || !reviewed[game.id])).slice(0, maxNew);
if (!pending.length) {
  console.log('No catalogue entries need an IGDB lookup. Use --retry to revisit unresolved titles.');
  process.exit(0);
}

const tokenResponse = await fetch('https://id.twitch.tv/oauth2/token', {
  method: 'POST',
  headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, grant_type: 'client_credentials' })
});
if (!tokenResponse.ok) throw new Error(`Twitch authentication returned HTTP ${tokenResponse.status}. Check the IGDB app credentials.`);
const { access_token: token } = await tokenResponse.json();
if (!token) throw new Error('Twitch did not return an access token.');

async function saveJson(file, value) {
  await mkdir(join(root, '.local'), { recursive: true });
  const temporary = `${file}.tmp`;
  await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`);
  await rename(temporary, file);
}

function queryFor(game) {
  const title = game.title.replace(/[\u0000-\u001f]/g, ' ').slice(0, 120);
  return `query games "${game.id}" { fields name,slug,alternative_names.name,platforms.name,first_release_date,summary,cover.image_id,url; search ${JSON.stringify(title)}; limit 15; };`;
}

async function fetchBatch(batch) {
  const body = batch.map(queryFor).join('\n');
  for (let attempt = 0; attempt < 4; attempt++) {
    const response = await fetch('https://api.igdb.com/v4/multiquery', {
      method: 'POST',
      headers: { 'Client-ID': clientId, Authorization: `Bearer ${token}`, Accept: 'application/json', 'Content-Type': 'text/plain' },
      body
    });
    if (response.status === 429 || response.status >= 500) {
      await new Promise(resolve => setTimeout(resolve, 1000 * (attempt + 1)));
      continue;
    }
    if (!response.ok) throw new Error(`IGDB returned HTTP ${response.status}: ${(await response.text()).slice(0, 300)}`);
    const result = await response.json();
    if (!Array.isArray(result)) throw new Error('IGDB returned an unexpected multiquery response.');
    return result;
  }
  throw new Error('IGDB rate limit or service error persisted after retries. Progress was saved through the previous batch.');
}

let matched = 0;
let unresolved = 0;
for (let offset = 0; offset < pending.length; offset += 10) {
  const batch = pending.slice(offset, offset + 10);
  const result = await fetchBatch(batch);
  const byName = new Map(result.map(item => [item.name, item.result || []]));
  for (const game of batch) {
    const candidates = byName.get(game.id);
    if (!candidates) throw new Error(`IGDB omitted result for ${game.id}; progress was saved through the previous batch.`);
    const selected = matchIgdbGame(game, candidates);
    if (selected) {
      overlays[game.id] = igdbOverlay(selected);
      delete reviewed[game.id];
      matched++;
    } else {
      reviewed[game.id] = {
        title: game.title,
        year: game.year,
        candidates: candidates.slice(0, 5).map(candidate => ({ id: candidate.id, name: candidate.name, url: candidate.url }))
      };
      unresolved++;
    }
  }
  await saveJson(outputPath, overlays);
  await saveJson(reviewPath, reviewed);
  console.log(`Checked ${Math.min(offset + 10, pending.length)}/${pending.length}; matched ${matched}; needs review ${unresolved}.`);
  if (offset + 10 < pending.length) await new Promise(resolve => setTimeout(resolve, 300));
}
console.log(`IGDB import complete: ${matched} matched, ${unresolved} unresolved. Unresolved candidates: ${reviewPath}`);
