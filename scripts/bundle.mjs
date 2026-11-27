import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { strToU8, unzipSync, zipSync } from 'fflate';

export const root = fileURLToPath(new URL('../', import.meta.url));
export const catalog = JSON.parse(await readFile(join(root, 'src/catalog.json'), 'utf8'));
const maxBundleSize = 96 * 1024 * 1024;

async function readDirectory(source, prefix = '') {
  const entries = {};
  for (const entry of await readdir(source, { withFileTypes: true })) {
    const name = `${prefix}${entry.name}`;
    if (entry.isDirectory()) {
      entries[`${name}/`] = new Uint8Array();
      Object.assign(entries, await readDirectory(join(source, entry.name), `${name}/`));
    } else if (entry.isFile()) {
      entries[name] = await readFile(join(source, entry.name));
    }
  }
  return entries;
}

function dosboxConfig(game) {
  return `[dosbox]
machine=svga_s3
memsize=${game.memory}

[cpu]
core=normal
cycles=fixed ${game.cpu}

[mixer]
rate=44100
blocksize=1024

[sblaster]
sbtype=sb16
sbbase=220
irq=7
dma=1
hdma=5
oplmode=auto

[speaker]
pcspeaker=true

[autoexec]
@echo off
mount c .
c:
${game.launch}
`;
}

export async function pack(game, source, output) {
  const input = source.toLowerCase().endsWith('.zip') ? unzipSync(await readFile(source)) : await readDirectory(source);
  const entries = Object.create(null);
  const savePath = game.save && new RegExp(game.save.pattern, 'i');
  let unpackedSize = 0;
  for (const [name, data] of Object.entries(input)) {
    if (!/^[A-Z0-9_.$!#%&'()@^~/-]+$/i.test(name) || name.startsWith('/') || name.split('/').some(part => part === '..' || part === '.')) {
      throw new Error(`Unsupported DOS path ${name} in ${basename(source)}.`);
    }
    const upperName = name.toUpperCase();
    if (savePath?.test(upperName)) continue;
    if (Object.hasOwn(entries, upperName)) throw new Error(`Duplicate DOS path ${upperName}.`);
    entries[upperName] = data;
    unpackedSize += data.length;
    if (unpackedSize > maxBundleSize) throw new Error('The prototype supports up to 96 MiB of unpacked DOS files per game.');
  }
  if (!Object.hasOwn(entries, game.launch)) throw new Error(`Missing ${game.launch} at the root of ${basename(source)}.`);
  entries['.jsdos/dosbox.conf'] = strToU8(dosboxConfig(game));
  entries['.jsdos/jsdos.json'] = strToU8(JSON.stringify({ version: '8' }));
  await mkdir(dirname(output), { recursive: true });
  await writeFile(output, zipSync(entries, { level: 6 }));
  console.log(`Packed ${game.title} → ${output}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [, , id, source, output] = process.argv;
  const game = catalog.find(entry => entry.id === id);
  if (!game || !source) {
    console.error('Usage: npm run bundle -- <game-id> <installed DOS folder or standard ZIP> [output.jsdos]');
    console.error(`Game IDs: ${catalog.map(entry => entry.id).join(', ')}`);
    process.exitCode = 1;
  } else {
    try {
      await pack(game, resolve(source), resolve(output ?? join(root, '.local/bundles', `${game.id}.jsdos`)));
    } catch (error) {
      console.error(error.message);
      process.exitCode = 1;
    }
  }
}
