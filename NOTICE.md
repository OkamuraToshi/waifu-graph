# Waifu-Graph notices

Copyright 2026 OkamuraToshi.

Waifu-Graph source code and project documentation are distributed under the Apache License, Version 2.0. See [LICENSE](LICENSE). The license applies to the project-authored source and documentation; it does not grant rights in third-party characters, artwork, names, trademarks, API responses, or externally hosted content.

## AI assistance disclosure

Waifu-Graph was conceived, specified, tested, directed, and iteratively refined by the project author. OpenAI Codex was used as an implementation, debugging, testing, documentation, and code-review assistant. The author defined the product concept, information model, interaction behavior, clustering semantics, architecture changes, license, and publication plan, and reviewed the resulting application.

OpenAI and Codex are not the author, publisher, sponsor, or operator of Waifu-Graph. No endorsement by OpenAI is claimed. AI-assisted output may resemble output provided to other users, so the repository history, human review, tests, and provenance records should be preserved.

## Third-party data providers

Third-party character suggestions are disabled by default. The first time a user enables or switches to a provider, the application asks the user to declare that they have already reviewed and accepted that provider's current terms and privacy practices and obtained any permission or other lawful basis needed for names, portraits, and returned data. Waifu-Graph cannot accept terms, grant rights, or give permission on a provider's behalf. The locally recorded declaration is not provider-issued authorization. Waifu-Graph does not endorse or warrant user-selected providers or their responses.

The built-in AniList adapter sends search terms to the public AniList GraphQL API at `https://graphql.anilist.co`. AniList data, names, media information, character identifiers, and portrait URLs remain subject to AniList's terms and to the rights of their respective owners. A modular custom JSON adapter can instead contact a user-configured HTTPS endpoint.

Waifu-Graph is not affiliated with, endorsed by, sponsored by, or operated by AniList. Access to the AniList API does not itself grant a license to copy, redistribute, or commercially exploit every portrait or other work linked by an API response. Users are responsible for confirming that they have permission or another lawful basis for any portrait they choose to display or redistribute.

AniList API terms: <https://docs.anilist.co/guide/terms-of-use>

## Anime, game, and media properties

Waifu-Graph is an independent fan-oriented organizational tool. It is not affiliated with or endorsed by anime studios, publishers, game developers, licensors, character creators, voice actors, or other rights holders. Character names, series titles, trademarks, logos, artwork, and other protected material belong to their respective owners.

The repository should not include third-party portrait files unless their source, license, permission, and required attribution are documented. Before saving a graph image, the application separately reminds users that they alone are responsible for confirming their right to create, use, publish, or share the export; a recorded provider agreement does not remove this confirmation. The project author is not responsible or liable for that action or use. User-created graph data and exported figures may contain third-party names or images and are not automatically covered by the project's Apache-2.0 license.

## Runtime code

The reviewed application source has no third-party JavaScript framework or vendored runtime library.
