# Waifu-Graph Privacy Disclosure

Effective date: 16 July 2026

This disclosure describes Waifu-Graph, a static client-side application intended for GitHub Pages. Waifu-Graph currently contains no analytics, advertising SDK, account system, or application-created tracking cookies.

## GitHub Pages application

### Local browser storage

The application stores the graph and preferences in the browser's `localStorage` under the key `waifu-graph/v1`. Stored content can include character names, sources, comments, traits, favorites, hidden status, portrait URLs, node positions, third-party access, the selected provider, a custom provider endpoint, and identifiers showing which provider terms the user previously confirmed.

This information remains in that browser profile unless the user exports it or another browser feature, extension, synced profile, device administrator, or person with access to the profile obtains it. The Reset graph action removes the active graph and restores default settings. A user can also remove the data through the browser's site-data controls.

### JSON import and export

Export JSON creates a local download containing the graph and portable graph settings. Waifu-Graph does not automatically upload that file. Third-party access, provider selection, the custom endpoint, and provider-agreement records are device-local preferences and are excluded from exports. Anyone who receives an exported file can read its other contents, so users should inspect it before sharing it.

Import JSON reads the selected file in the browser and replaces the current graph after validation. The application does not send an imported file to a Waifu-Graph server or let an imported file enable third-party access. Imports are limited to 2 MB, 1,000 character records, bounded nesting/value counts, and documented field lengths.

### Optional third-party character queries

Third-party suggestions are disabled by default. Before first use of a provider, the user must explicitly confirm that they have already accepted that provider's terms and privacy practices and obtained any permission or other lawful basis they need. This confirmation is stored locally per provider; it is the user's declaration, not authorization granted or verified by Waifu-Graph or the provider. After confirmation, when a user enables suggestions, opens the add/edit window, and enters enough name characters, the application waits briefly and sends that search term to the selected provider. Additional pages may be requested when the suggestion list is scrolled. Disabling the preference prevents new requests, hides suggestions, and aborts an active request where the browser permits.

The built-in AniList adapter sends a GraphQL request to `https://graphql.anilist.co`. The custom JSON adapter sends an HTTPS GET request to the endpoint entered by the user with `search`, `page`, and `perPage` parameters. The request does not intentionally include the complete saved graph. The selected provider and network intermediaries may receive the typed search term and ordinary connection information such as the user's IP address, user agent, timing, and request metadata according to their own practices and policies.

Users are responsible for selecting a provider whose terms, privacy practices, intellectual-property treatment, security, CORS policy, and availability they accept. Custom endpoint URLs are stored locally; users should not put passwords, access tokens, or other secrets in them. Manual character entry remains available without enabling a provider.

### Portrait-host requests

When a character has a portrait URL, the browser requests that image from the URL's host so it can draw the node, suggestion, or inspector image. That host may receive the user's IP address, user agent, timing, and other normal request metadata. The static Content Security Policy permits same-origin, `data:`, `blob:`, and HTTPS image sources; it blocks ordinary HTTP image loads or upgrades them to HTTPS where supported. The page uses a `no-referrer` policy to avoid sending the Waifu-Graph page address as the HTTP referrer.

Waifu-Graph first requests portraits in an export-safe cross-origin mode. PNG exports retain portraits whose hosts permit that browser use. When a remote host does not permit its portrait to be included in an origin-clean canvas, export continues with only that blocked portrait replaced by the character's initials. A provider-agreement declaration cannot override the host's browser security policy. Waifu-Graph does not guarantee the availability, privacy practices, safety, or licensing status of a user-selected portrait host.

### Security policy

A Content Security Policy limits executable code to the application origin. Because users may select a custom provider, connections and images may use user-selected HTTPS origins; ordinary HTTP endpoints are not permitted.

## Data control and sharing

- Avoid entering private or sensitive comments that should not be stored in the browser or exported.
- Review JSON and PNG exports before publishing or sharing them; the separate PNG confirmation still applies after a provider agreement is recorded.
- Use portraits only when their privacy and intellectual-property terms are acceptable.
- Leave third-party character data disabled, or select only a provider whose practices and terms are acceptable.
- Use Reset graph or the browser's site-data controls to remove the local graph.
- The project owner should update this disclosure if analytics, hosting, accounts, telemetry, new external APIs, or new storage practices are introduced.

Questions or privacy reports should use the contact channel published in the repository.
