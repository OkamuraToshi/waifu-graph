const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;

async function readJsonResponse(response) {
  const declaredLength = Number(response.headers?.get?.('content-length'));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_RESPONSE_BYTES) throw new Error('The custom API response is larger than 2 MB.');
  const text = await response.text();
  if (new TextEncoder().encode(text).byteLength > MAX_RESPONSE_BYTES) throw new Error('The custom API response is larger than 2 MB.');
  return JSON.parse(text);
}

export const customJsonProvider = Object.freeze({
  id: 'custom-json',
  label: 'Custom JSON API',
  minimumQueryLength: 2,
  requiresEndpoint: true,
  termsRevision: '1',
  async search(search, { page = 1, perPage = 12, endpoint, signal } = {}) {
    let url;
    try { url = new URL(String(endpoint || '').trim()); }
    catch { throw new Error('Enter a valid custom API endpoint.'); }
    if (url.protocol !== 'https:') throw new Error('Custom API endpoints must use HTTPS.');
    if (url.username || url.password) throw new Error('Custom API endpoints cannot contain embedded credentials.');
    url.searchParams.set('search', search);
    url.searchParams.set('page', String(page));
    url.searchParams.set('perPage', String(perPage));
    const response = await fetch(url, { headers: { Accept: 'application/json' }, signal });
    if (!response.ok) throw new Error(`The custom API returned HTTP ${response.status}.`);
    const payload = await readJsonResponse(response);
    const characters = Array.isArray(payload) ? payload : payload?.characters;
    if (!Array.isArray(characters)) throw new Error('The custom API response must contain a characters array.');
    return { characters, hasNextPage: Boolean(payload?.hasNextPage) };
  },
});
