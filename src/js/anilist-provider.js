const QUERY = `query ($search: String, $page: Int!, $perPage: Int!) {
  Page(page: $page, perPage: $perPage) {
    pageInfo { hasNextPage }
    characters(search: $search, sort: [FAVOURITES_DESC]) {
      id
      name { full }
      image { large }
      media(perPage: 1) { nodes { title { userPreferred } } }
    }
  }
}`;

export const anilistProvider = Object.freeze({
  id: 'anilist',
  label: 'AniList',
  minimumQueryLength: 2,
  termsUrl: 'https://docs.anilist.co/guide/terms-of-use',
  termsRevision: '1',
  async search(search, { page = 1, perPage = 12, signal } = {}) {
    const response = await fetch('https://graphql.anilist.co', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ query: QUERY, variables: { search, page, perPage } }),
      signal,
    });
    if (!response.ok) throw new Error('AniList could not be reached right now.');
    const payload = await response.json();
    if (payload.errors?.length) throw new Error(payload.errors[0].message || 'AniList search failed.');
    return {
      characters: (payload.data?.Page?.characters ?? []).map((character) => ({
        id: character.id,
        name: character.name?.full,
        source: character.media?.nodes?.[0]?.title?.userPreferred,
        image: character.image?.large,
      })),
      hasNextPage: Boolean(payload.data?.Page?.pageInfo?.hasNextPage),
    };
  },
});
