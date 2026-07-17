# Waifu-Graph

![Waifu-Graph graphical abstract showing a constellation-style character affinity graph](assets/waifu-graph-graphical-abstract.png)

<sub>Graphical abstract generated with Codex</sub>

Waifu-Graph is a local-first character affinity map for anime and game fans. Characters are nodes, shared traits create weighted edges, and overlapping similarity clusters reveal preference patterns. A new installation opens on a blank canvas.

Waifu-Graph is built as static HTML, CSS, and modular JavaScript for deployment on GitHub Pages.

Created and directed by [OkamuraToshi](https://github.com/OkamuraToshi).


## Run locally

No build step, JavaScript framework, package installation, or server-side application runtime is required.
Serve the project root with any local static-file server and open the address it provides. Example:
```
python -m http.server [4-digit port]
```
Then open with: **http://localhost:[4-digit port]/**

> [!WARNING]
> Opening `index.html` directly with a `file:` URL is not recommended because browser module and security rules differ from HTTP hosting.


## Current features

- Interactive force-directed graph with portrait nodes, weighted similarity edges, smooth pan/zoom and dragging, and a stable layout that stops moving once settled
- Overlapping preference clusters with adjustable similarity, repulsion, and edge-approximation controls
- Character creation and editing with manual entry, optional user-selected data providers, custom traits, favorites, and visibility controls
- Rich exploration through filters, inspectors, node and edge selection, contextual actions, and top-character ranking
- Local-first persistence with validated JSON import/export, responsibility-confirmed PNG graph export, recentering, and complete reset


## GitHub Pages release hardening

The application includes the following pre-publication protections:

- A meta-delivered Content Security Policy limits scripts and fonts to the site origin and permits connections and images from HTTPS origins selected by the user.
- A `no-referrer` policy reduces information sent to portrait hosts.
- JSON imports are limited before parsing and structurally validated.
- Privacy, AI-assistance, third-party, and non-affiliation disclosures are included and linked from the interface.

Because arbitrary user-selected portrait URLs are a feature, `img-src` permits HTTPS image hosts.


## Import validation limits

The application applies the following graph constraints:

| Limit | Value |
| --- | ---: |
| Import file text | 2 MB |
| Character records | 1,000 |
| JSON nesting | 8 levels |
| JSON values inspected by the static validator | 30,000 |
| Character ID / data-provider ID | 128 characters |
| Name / source | 200 characters each |
| Comment | 4,000 characters |
| Individual trait | 200 characters |
| Portrait URL | 2,048 characters |

Imports reject malformed JSON, excessive record counts, excessive nesting/value counts, oversized fields, non-object character records, object-valued text, malformed traits/API metadata, and prototype-related keys.

## Data and external requests

Graph data is stored under the browser `localStorage` key `waifu-graph/v1`. JSON export creates a local file; import is processed in the browser. The complete details and deletion instructions are in [PRIVACY.md](PRIVACY.md).

Third-party character suggestions are disabled by default. The first time a user enables or switches to a provider, Waifu-Graph requires an explicit declaration that the user has already reviewed and accepted that provider's current terms and privacy practices and obtained any permission or other lawful basis needed for its names, portraits, and returned data. Waifu-Graph is independent from providers and cannot grant or accept permission on their behalf. Cancelling leaves access disabled or restores the prior provider. A user can choose the built-in AniList adapter or a compatible custom HTTPS JSON endpoint; search terms and pagination values are sent only to the selected provider, and manual entry remains available without external data.

> [!WARNING]
> The custom endpoint is experimental; use it with caution.

The provider registry in [`src/js/api-providers.js`](src/js/api-providers.js) gives every adapter the same `search` interface and normalizes its results before the application uses them. Additional adapters can be registered without changing the form or suggestion workflow. The custom adapter calls the configured endpoint with `search`, `page`, and `perPage` query parameters and expects:

```json
{
  "characters": [
    { "id": "optional-id", "name": "Character name", "source": "Series", "image": "https://example.com/image.jpg" }
  ],
  "hasNextPage": false
}
```

Custom endpoints must use HTTPS and allow browser CORS requests. Do not place credentials or secrets in the URL.
Provider access, selection, custom endpoints, and first-use agreement records are stored locally and are not included in graph exports or applied from imports.
A recorded agreement is only the user's declaration; it is not provider-issued authorization.

> [!CAUTION]
> The repository does not include or license anime portrait files. Users and deployers are responsible for confirming the rights and terms applicable to portraits and other third-party material.


## License and notices

Waifu-Graph source code and project documentation are licensed under the [Apache License, Version 2.0](LICENSE).

- [NOTICE.md](NOTICE.md) contains the AI-assistance disclosure, data-provider disclosures, third-party treatment, and non-affiliation statement.
- [PRIVACY.md](PRIVACY.md) explains local storage, JSON import/export, optional provider queries, portrait-host requests, and user data controls.

Apache-2.0 applies to the project-authored source and documentation. It does not grant rights in third-party anime/game characters, artwork, trademarks, API responses, or user-supplied content.
