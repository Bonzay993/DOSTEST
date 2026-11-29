export const normalizeTitle = value => String(value || '')
  .normalize('NFKD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()
  .replace(/&/g, ' and ')
  .replace(/[^a-z0-9]+/g, ' ')
  .trim()
  .replace(/\s+/g, ' ');

const isDos = candidate => (candidate.platforms || []).some(platform =>
  /^(?:ms[- ]?)?dos$/i.test(platform.name || ''));

export function matchIgdbGame(reference, candidates) {
  const title = normalizeTitle(reference.title);
  const exact = candidates.filter(candidate => {
    const names = [candidate.name, ...(candidate.alternative_names || []).map(item => item.name)];
    return isDos(candidate) && names.some(name => normalizeTitle(name) === title);
  });
  const dated = exact.filter(candidate => {
    if (!reference.year || !candidate.first_release_date) return true;
    const year = new Date(candidate.first_release_date * 1000).getUTCFullYear();
    return Math.abs(year - reference.year) <= 5;
  });
  return dated.length === 1 ? dated[0] : null;
}

export function igdbOverlay(candidate) {
  const url = candidate.url && /^https:\/\/(?:www\.)?igdb\.com\/games\//i.test(candidate.url)
    ? candidate.url : `https://www.igdb.com/games/${candidate.slug}`;
  const imageId = candidate.cover?.image_id;
  return {
    igdbId: candidate.id,
    igdbUrl: url,
    description: typeof candidate.summary === 'string' ? candidate.summary.trim() : '',
    cover: typeof imageId === 'string' && /^[a-z0-9]+$/i.test(imageId)
      ? `https://images.igdb.com/igdb/image/upload/t_cover_big/${imageId}.jpg`
      : null,
    imageCredit: 'Cover image via IGDB; edition may vary.'
  };
}
