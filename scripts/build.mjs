import { cp, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { catalog, root } from './bundle.mjs';

const local = process.argv.includes('--local');
const output = join(root, local ? 'dist.local' : 'dist');
const entries = JSON.parse(await readFile(join(root, 'src/hosted-games.json'), 'utf8'));
const wikidataGames = JSON.parse(await readFile(join(root, 'src/wikidata-games.json'), 'utf8'));
const igdbGames = JSON.parse(await readFile(join(root, 'src/igdb-games.json'), 'utf8'));
if (typeof entries !== 'object' || entries === null || Array.isArray(entries)) throw new Error('Invalid hosted-games.json.');

for (const [id, deployment] of Object.entries(entries)) {
  if (!catalog.some(game => game.id === id) || !deployment?.permission || !deployment?.bundle?.startsWith('https://')) {
    throw new Error(`Hosted game ${id} requires a catalogue entry, an HTTPS bundle URL and a permission record.`);
  }
}

await rm(output, { recursive: true, force: true });
await mkdir(join(output, 'emulator'), { recursive: true });
for (const file of await readdir(join(root, 'src'))) {
  if (!['hosted-games.json', 'catalog.json', 'wikidata-games.json', 'igdb-games.json'].includes(file)) await cp(join(root, 'src', file), join(output, file), { recursive: true });
}
for (const file of ['emulators.js', 'wdosbox.js', 'wdosbox.wasm', 'wlibzip.js', 'wlibzip.wasm']) {
  await cp(join(root, 'node_modules/emulators/dist', file), join(output, 'emulator', file));
}
await cp(join(root, 'node_modules/emulators/LICENSE'), join(output, 'emulator/LICENSE.txt'));

const publisher = local ? '' : process.env.DOSTEST_ADSENSE_PUBLISHER?.trim();
const adSlot = local ? '' : process.env.DOSTEST_ADSENSE_SLOT?.trim();
const adDomain = local ? '' : process.env.DOSTEST_ADSENSE_DOMAIN?.trim().toLowerCase();
if (publisher && !/^pub-\d{16}$/.test(publisher)) throw new Error('Use the public AdSense publisher ID in pub-################ format.');
if (adSlot && (!publisher || !/^\d{10}$/.test(adSlot) || !/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/.test(adDomain ?? ''))) {
  throw new Error('A manual ad slot requires a valid publisher ID, slot ID and public hostname.');
}
if (publisher) {
  if (Object.keys(igdbGames).length && process.env.DOSTEST_IGDB_COMMERCIAL_APPROVED !== 'true') {
    throw new Error('IGDB data is in this build. Confirm commercial IGDB partnership before enabling AdSense, then set DOSTEST_IGDB_COMMERCIAL_APPROVED=true.');
  }
  const indexPath = join(output, 'index.html');
  const html = await readFile(indexPath, 'utf8');
  await writeFile(indexPath, html.replace('</head>', `  <meta name="google-adsense-account" content="ca-${publisher}">\n</head>`));
  await writeFile(join(output, 'ads.txt'), `google.com, ${publisher}, DIRECT, f08c47fec0942fa0\n`);
}
await writeFile(join(output, 'advertising.json'), JSON.stringify(adSlot ? { client: `ca-${publisher}`, slot: adSlot, hostname: adDomain } : null));

const publishedCatalog = await Promise.all(catalog.map(async ({ launch, memory, cpu, ...game }) => {
  let bundle = entries[game.id]?.bundle ?? null;
  const localFile = join(root, '.local/bundles', `${game.id}.jsdos`);
  if (local && await stat(localFile).catch(() => null)) {
    await mkdir(join(output, 'bundles'), { recursive: true });
    await cp(localFile, join(output, 'bundles', `${game.id}.jsdos`));
    bundle = `./bundles/${game.id}.jsdos`;
  }
  return { ...game, bundle };
}));
const normalizeTitle = title => title.toLocaleLowerCase('en').normalize('NFKD').replace(/[^a-z0-9]/g, '');
const featuredTitles = new Set(publishedCatalog.map(game => normalizeTitle(game.title)));
const references = wikidataGames.filter(game => !featuredTitles.has(normalizeTitle(game.title))).map(game => {
  const extra = igdbGames[game.id];
  if (!extra) return game;
  if (!Number.isInteger(extra.igdbId) || !/^https:\/\/(?:www\.)?igdb\.com\/games\//.test(extra.igdbUrl)) {
    throw new Error(`Invalid IGDB record for ${game.id}.`);
  }
  return {
    ...game,
    igdbId: extra.igdbId,
    igdbUrl: extra.igdbUrl,
    description: extra.description || null,
    cover: /^https:\/\/images\.igdb\.com\/igdb\/image\/upload\//.test(extra.cover || '') ? extra.cover : null,
    imageCredit: 'Cover image via IGDB; edition may vary.'
  };
});
await writeFile(join(output, 'catalog.json'), JSON.stringify([...publishedCatalog, ...references]));
console.log(`Published ${publishedCatalog.length} player entries and ${references.length} Wikidata catalogue entries.`);
console.log(`Built ${output}`);
