import { createCharacter } from './data.js';
import { IMPORT_LIMITS, STORAGE_KEY } from './constants.js';

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const isRecord = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

function byteLength(text) {
  return new TextEncoder().encode(text).byteLength;
}

function validateJsonShape(root) {
  const stack = [{ value: root, depth: 0 }];
  let entries = 0;
  while (stack.length) {
    const { value, depth } = stack.pop();
    if (depth > IMPORT_LIMITS.maxJsonDepth) throw new Error(`Imported JSON cannot be nested more than ${IMPORT_LIMITS.maxJsonDepth} levels.`);
    if (!value || typeof value !== 'object') continue;
    const pairs = Array.isArray(value) ? value.entries() : Object.entries(value);
    for (const [key, child] of pairs) {
      if (!Array.isArray(value) && FORBIDDEN_KEYS.has(key)) throw new Error(`Imported JSON contains the unsupported key "${key}".`);
      entries += 1;
      if (entries > IMPORT_LIMITS.maxJsonEntries) throw new Error('Imported JSON contains too many values.');
      if (child && typeof child === 'object') stack.push({ value: child, depth: depth + 1 });
    }
  }
}

export function loadSavedGraph() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!Array.isArray(data.characters)) return null;
    return {
      characters: data.characters.map(createCharacter).filter((character) => character.name && character.source),
      settings: data.settings && typeof data.settings === 'object' ? data.settings : {},
    };
  } catch {
    return null;
  }
}

export function saveGraph(characters, settings) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), characters, settings }));
}

export function parseImportedGraph(text) {
  if (typeof text !== 'string') throw new Error('Imported graph data must be text.');
  if (byteLength(text) > IMPORT_LIMITS.maxBytes) throw new Error(`Import files must be ${IMPORT_LIMITS.maxBytes / (1024 * 1024)} MB or smaller.`);
  const data = JSON.parse(text);
  validateJsonShape(data);
  if (!Array.isArray(data) && !isRecord(data)) throw new Error('The imported JSON must be an object or an array of characters.');
  const rawCharacters = Array.isArray(data) ? data : data.characters;
  if (!Array.isArray(rawCharacters)) throw new Error('This file does not contain a characters array.');
  if (rawCharacters.length > IMPORT_LIMITS.maxCharacters) throw new Error(`A graph can contain at most ${IMPORT_LIMITS.maxCharacters} characters.`);
  const characters = rawCharacters.map((record, index) => {
    try { return createCharacter(record); }
    catch (error) { throw new Error(`Character ${index + 1}: ${error.message}`); }
  }).filter((character) => character.name && character.source);
  if (!characters.length && rawCharacters.length) throw new Error('Each character needs at least a name and source.');
  if (!Array.isArray(data) && data.settings !== undefined && !isRecord(data.settings)) throw new Error('Import settings must be an object.');
  return { characters, settings: !Array.isArray(data) && isRecord(data.settings) ? data.settings : {} };
}

export function downloadText(filename, text, type = 'application/json') {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([text], { type }));
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 500);
}
