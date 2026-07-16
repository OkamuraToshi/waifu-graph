import { IMPORT_LIMITS } from './constants.js';
import { anilistProvider } from './anilist-provider.js';
import { customJsonProvider } from './custom-api.js';

export const DEFAULT_DATA_PROVIDER = 'anilist';
export const CUSTOM_DATA_PROVIDER = 'custom-json';

const providers = new Map();
const text = (value, maximum) => ['string', 'number'].includes(typeof value) ? String(value).trim().slice(0, maximum) : '';

function normalizedTermsUrl(value) {
  const termsUrl = text(value, IMPORT_LIMITS.maxImageUrlLength);
  if (!termsUrl) return '';
  try { return new URL(termsUrl).protocol === 'https:' ? termsUrl : ''; }
  catch { return ''; }
}

function normalizedImage(value) {
  const image = text(value, IMPORT_LIMITS.maxImageUrlLength);
  if (!image) return '';
  try { return new URL(image).protocol === 'https:' ? image : ''; }
  catch { return ''; }
}

function normalizeCharacter(character) {
  if (!character || typeof character !== 'object' || Array.isArray(character)) return null;
  const name = text(character.name, IMPORT_LIMITS.maxNameLength);
  if (!name) return null;
  return {
    id: text(character.id, IMPORT_LIMITS.maxIdLength),
    name,
    source: text(character.source, IMPORT_LIMITS.maxSourceLength),
    image: normalizedImage(character.image),
  };
}

export function registerDataProvider(provider) {
  if (!provider || typeof provider !== 'object') throw new TypeError('Data providers must be objects.');
  const id = String(provider.id || '').trim();
  const label = String(provider.label || '').trim();
  if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(id)) throw new TypeError('Data providers need a lowercase ID containing only letters, numbers, and hyphens.');
  if (!label || typeof provider.search !== 'function') throw new TypeError('Data providers need a label and search function.');
  const registered = Object.freeze({
    ...provider,
    id,
    label,
    minimumQueryLength: Math.max(1, Number(provider.minimumQueryLength) || 2),
    requiresEndpoint: Boolean(provider.requiresEndpoint),
    termsUrl: normalizedTermsUrl(provider.termsUrl),
    termsRevision: text(provider.termsRevision, 64) || '1',
  });
  providers.set(id, registered);
  return registered;
}

export function listDataProviders() {
  return [...providers.values()].map(({ id, label, minimumQueryLength, requiresEndpoint, termsUrl, termsRevision }) => ({ id, label, minimumQueryLength, requiresEndpoint, termsUrl, termsRevision }));
}

export function getDataProvider(id) {
  return providers.get(id) || null;
}

export async function searchDataProvider(id, search, options = {}) {
  const provider = getDataProvider(id);
  if (!provider) throw new Error('The selected data provider is unavailable.');
  const result = await provider.search(String(search ?? '').trim(), options);
  if (!result || !Array.isArray(result.characters)) throw new Error(`${provider.label} returned an invalid response.`);
  return {
    characters: result.characters.map(normalizeCharacter).filter(Boolean),
    hasNextPage: Boolean(result.hasNextPage),
  };
}

registerDataProvider(anilistProvider);
registerDataProvider(customJsonProvider);
