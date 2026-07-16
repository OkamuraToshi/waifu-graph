export const TRAIT_FIELDS = [
  'hair_color', 'hairstyle', 'eye_color', 'ear_type', 'clothes_color', 'race',
  'personality', 'class', 'height', 'birthday', 'blood_type', 'voice_actor', 'other',
];

export const TRAIT_LABELS = {
  hair_color: 'hair color', hairstyle: 'hairstyle', eye_color: 'eye color', ear_type: 'ear type',
  clothes_color: 'clothes color', race: 'race', personality: 'personality', class: 'class',
  height: 'height', birthday: 'birthday', blood_type: 'blood type', voice_actor: 'voice actor', other: 'other', source: 'source',
};

export const CLUSTER_COLORS = ['#a991ff', '#f7a5ce', '#6bd5c1', '#79b9ff', '#f7be6b', '#ff8d9b', '#a6cf70'];

export const STORAGE_KEY = 'waifu-graph/v1';

export const IMPORT_LIMITS = Object.freeze({
  maxBytes: 2 * 1024 * 1024,
  maxCharacters: 1000,
  maxJsonDepth: 8,
  maxJsonEntries: 30000,
  maxIdLength: 128,
  maxNameLength: 200,
  maxSourceLength: 200,
  maxCommentLength: 4000,
  maxTraitLength: 200,
  maxImageUrlLength: 2048,
});
