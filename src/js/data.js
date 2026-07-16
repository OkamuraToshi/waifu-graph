import { IMPORT_LIMITS, TRAIT_FIELDS } from './constants.js';

const uid = () => globalThis.crypto?.randomUUID?.() ?? `character-${Date.now()}-${Math.random().toString(16).slice(2)}`;
const isRecord = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

function limitedText(value, label, maximum) {
  if (value === undefined || value === null) return '';
  if (!['string', 'number'].includes(typeof value)) throw new Error(`${label} must be text.`);
  const text = String(value).trim();
  if (text.length > maximum) throw new Error(`${label} is longer than ${maximum} characters.`);
  return text;
}

export function emptyTraits(values = {}) {
  if (!isRecord(values)) throw new Error('Traits must be an object.');
  return Object.fromEntries(TRAIT_FIELDS.map((field) => [
    field,
    limitedText(values[field], `Trait "${field}"`, IMPORT_LIMITS.maxTraitLength),
  ]));
}

export function createCharacter(values = {}) {
  if (!isRecord(values)) throw new Error('Character records must be objects.');
  const api = values.api === undefined || values.api === null ? {} : values.api;
  if (!isRecord(api)) throw new Error('Character API metadata must be an object.');
  const apiId = api.id === undefined || api.id === null || api.id === ''
    ? null
    : limitedText(api.id, 'Data provider ID', IMPORT_LIMITS.maxIdLength);
  return {
    id: limitedText(values.id, 'Character ID', IMPORT_LIMITS.maxIdLength) || uid(),
    name: limitedText(values.name, 'Name', IMPORT_LIMITS.maxNameLength),
    source: limitedText(values.source, 'Source', IMPORT_LIMITS.maxSourceLength),
    comment: limitedText(values.comment, 'Comment', IMPORT_LIMITS.maxCommentLength),
    traits: emptyTraits(values.traits),
    api: {
      retrieved: Boolean(api.retrieved),
      id: apiId,
      provider: limitedText(api.provider, 'Data provider', IMPORT_LIMITS.maxIdLength),
      image: limitedText(api.image || values.image, 'Portrait URL', IMPORT_LIMITS.maxImageUrlLength),
    },
    hidden: Boolean(values.hidden),
    favorite: Boolean(values.favorite),
    position: Number.isFinite(values.position?.x) && Number.isFinite(values.position?.y)
      ? { x: values.position.x, y: values.position.y }
      : null,
  };
}
