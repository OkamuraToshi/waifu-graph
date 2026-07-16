import { anilistProvider } from './anilist-provider.js';

export { anilistProvider } from './anilist-provider.js';

// Compatibility export for code that used the original module directly.
export const searchAniList = (search, options) => anilistProvider.search(search, options);
