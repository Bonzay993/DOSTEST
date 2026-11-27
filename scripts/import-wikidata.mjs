import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { root } from './bundle.mjs';

// Wikidata's DOS report is a snapshot of items with platform (P400) = DOS (Q170434).
const source = 'https://www.wikidata.org/wiki/Wikidata:WikiProject_Video_games/Reports/Platform/DOS';
const response = await fetch(source, {
  headers: { 'User-Agent': 'DOSTEST-Arcade/0.1 (metadata importer; https://github.com/Bonzay993/DOSTEST)' }
});
if (!response.ok) throw new Error(`Wikidata report returned HTTP ${response.status}.`);
const html = await response.text();
const table = html.match(/<table class="wikitable sortable">([\s\S]*?)<\/table>/)?.[1];
if (!table) throw new Error('The Wikidata DOS report table was not found.');

const decode = value => value.replace(/&#(?:x([\da-f]+)|(\d+));|&([a-z]+);/gi, (entity, hex, dec, name) => {
  if (hex || dec) {
    const point = Number.parseInt(hex ?? dec, hex ? 16 : 10);
    return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : entity;
  }
  return { amp: '&', apos: "'", quot: '"', lt: '<', gt: '>', nbsp: ' ' }[name.toLowerCase()] ?? entity;
});
const plain = value => decode(value.replace(/<br\s*\/?\s*>/gi, ', ').replace(/<[^>]*>/g, '')).replace(/\s+/g, ' ').trim();
const games = [];
const seen = new Set();
for (const row of table.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)) {
  const cells = [...row[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/g)].map(match => match[1]);
  if (cells.length < 7) continue;
  const qid = cells[0].match(/href="\/wiki\/(Q\d+)"/)?.[1];
  const title = plain(cells[0]);
  const type = plain(cells[4]);
  if (!qid || !title || seen.has(qid) || !/video game|computer game|interactive fiction/i.test(type)) continue;
  seen.add(qid);
  const genre = plain(cells[2]);
  const developer = plain(cells[5]);
  const publisher = plain(cells[6]);
  const year = Number(cells[3].match(/(?:^|>|\s)(\d{4})/)?.[1]) || null;
  games.push({
    id: `wd-${qid.toLowerCase()}`,
    title,
    genre: genre || 'DOS game',
    year,
    developer: developer || null,
    publisher: publisher || null,
    source: `https://www.wikidata.org/wiki/${qid}`
  });
}
if (games.length < 900) throw new Error(`Only ${games.length} DOS game records were parsed. Check the report format.`);
games.sort((a, b) => a.title.localeCompare(b.title, 'en') || a.id.localeCompare(b.id));
await writeFile(join(root, 'src/wikidata-games.json'), `${JSON.stringify(games)}\n`);
console.log(`Imported ${games.length} DOS records from Wikidata.`);
