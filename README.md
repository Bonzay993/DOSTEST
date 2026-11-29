# DOS Arcade

DOS Arcade is a static browser player for the original DOS executables. A pinned js-dos runtime runs DOSBox in a browser worker. The host serves the website, emulator and any approved game bundles. Saves are stored per game edition in IndexedDB on each browser profile.

The library includes four configured player entries and 2,492 additional DOS catalogue entries imported from Wikidata. Search works across titles, genres, developers and publishers. Catalogue-only pages show source metadata and clearly state that no game bundle is available. They do not launch games.

## Run the prototype

```powershell
npm.cmd ci
npm.cmd run build:local
npm.cmd run dev
```

Open `http://127.0.0.1:4173/`. The local build picks up `.jsdos` files from `.local/bundles`. The development server binds to loopback. Use `DOSTEST_PORT` to select another port if needed. `npm.cmd run build` writes the deployment build to `dist` with any hosted URLs in `src/hosted-games.json`. That build never copies `.local` files. A game without a hosted URL can open a local `.jsdos` bundle directly in the browser.

## Game files and additions

| Game | Local source and launch | Save support |
| --- | --- | --- |
| Scorched Earth | Extract the full Scorched Earth 1.50 shareware archive. The supplied `[2]` archive uses an older ZIP compression method that 7-Zip can extract. Launch `SCORCH.EXE`. | While in the buying menu, open the F1 menu. Enter a DOS filename ending in `.SAV`, such as `ROUND1.SAV`, and confirm the in-game save. Set **Cash at Start** in the Economics menu to reach the buying menu before the first round. |
| X-COM: Terror from the Deep | Run `INSTALL.EXE` from the supplied `Install` directory inside DOSBox and install to `C:\MPS\TFTD`. Pass that installed directory to the bundle script. Launch `TERROR.COM`. | Named campaign slots in `GAME_1` through `GAME_10`. |
| Wolfenstein 3D | The supplied registered game directory contains `.WL6` data. Launch `WOLF3D.EXE`. | In-game save slots in `SAVEGAM*.WL6`. |
| Worms | The supplied copy is Team17's multiplayer demo v2. Launch `WRMS.EXE`. | The demo documentation lists full save options for the full release. |

Create a catalogue entry in [src/catalog.json](src/catalog.json) with a unique ID, launch command, CPU cycles, memory, game instructions and touch keys. Use a rights-cleared image under `src` and set `cover` to its relative URL, or use one of the original cover styles. For supported games, specify an edition version and a pattern restricted to the save data files. Leave `save` set to `null` for unsupported or unconfirmed layouts.

```powershell
npm.cmd run bundle -- <game-id> 'C:\path\to\installed DOS files'
npm.cmd run build:local
```

Keep the rights record for the exact edition, the game data and cover art before hosting a title. The supplied copies are for local play. The registered Wolfenstein 3D files are distinct from the shareware episode. A release described as a demo, shareware or abandonware needs an edition-specific redistribution basis. Advertising can change which licence terms apply.

## Verify a game

1. Start it from its library card, enter a playable round or level and check the main controls. Test keyboard and mouse on desktop and touch controls with the tablet in both orientations.
2. Check game audio, mute and unmute, fullscreen and exit from fullscreen. Test a real touch device as part of Android acceptance.
3. For a supported game, create a named save inside the DOS game and click the website's **Save** button. Reopen the page in the same browser profile, start the game and load that name from the in-game menu.
4. Download a backup. Open a separate browser profile, restore it, start the game and load the same in-game slot. Try a backup from another game and verify that the player rejects it.
5. Repeat on the deployment origin. Moving to a different hostname or clearing website data creates a different local storage context. Use downloaded backups to carry existing progress across.

The website persists game files. It does not capture the CPU or memory state at the instant you press Save. A save is confirmed after the browser database transaction completes. Games that change files while running may require saving at a stable in-game menu. The storage interface keeps the game and edition key plus a revision, which gives a future account-backed implementation a basis for per-user records and conflict detection.

## Wikidata catalogue

`src/wikidata-games.json` is a checked-in snapshot of the [Wikidata DOS platform report](https://www.wikidata.org/wiki/Wikidata:WikiProject_Video_games/Reports/Platform/DOS). Refresh it with `npm.cmd run import:wikidata`, then run `npm.cmd run build`. The importer keeps records marked as video games or interactive fiction and writes stable IDs based on Wikidata QIDs. The build omits entries whose normalized title duplicates one of the four configured players. The import returned 2,495 records on 28 November 2026 and the build exposes 2,492 of them alongside the players. Records contain title, genre, first listed release year, developer, publisher and a direct Wikidata link when those fields are present. Wikidata [releases structured data under CC0](https://www.wikidata.org/wiki/Wikidata:Licensing).

The imported titles are references. To make one playable, obtain an edition that may be distributed on the intended ad-supported site, add its player configuration and instructions to `src/catalog.json`, build and test a `.jsdos` bundle, then add a hosting permission record in `src/hosted-games.json`. Browser play and local saving need testing for each edition. Catalogue-only entries use typographic CSS covers unless enriched with IGDB. The owner-only private Site uses unaltered original in-game screenshots captured from the four supplied editions. Those image files are kept in the separate private Site source with the test bundles, not this public GitHub repository.

### IGDB catalogue enrichment

The optional IGDB importer adds summaries and real game cover images to confidently matched Wikidata catalogue entries. IGDB's selected cover may be from another edition, so cover editions still need review. It does not supply game binaries or turn catalogue entries into playable games. It searches ten titles per API request, accepts only an exact title or alternative-name match with a DOS platform and plausible release year, and puts ambiguous results in `.local/igdb-review.json` for review. Successful matches are cached in `src/igdb-games.json`; the build merges that file with Wikidata and shows the IGDB source and attribution on enriched pages. It uses published artwork from IGDB rather than generated replacement covers.

To run it, create a Twitch developer application as described in the [IGDB authentication guide](https://api-docs.igdb.com/#account-creation). Put its credentials in the ignored local file `.local/igdb-credentials.json` as `{"clientId":"YOUR_ID","clientSecret":"YOUR_SECRET"}`, or set `IGDB_CLIENT_ID` and `IGDB_CLIENT_SECRET` as environment variables. Never put the secret in source files, chat or browser code. Then run `npm.cmd run import:igdb -- --limit=100` for a first batch, inspect the matched catalogue pages and `.local/igdb-review.json`, and run `npm.cmd run import:igdb` for the remaining entries. Run `npm.cmd run build` afterward. The importer resumes from saved matches and review records; `--retry` rechecks unresolved titles. The browser never sees the API credentials. IGDB documents [four requests per second](https://api-docs.igdb.com/#rate-limits) and [recommends caching](https://api-docs.igdb.com/#faq); the importer runs below that limit.

The [IGDB FAQ](https://api-docs.igdb.com/#faq) says API access can be free for a commercial project, but use in a monetized product requires a commercial partnership and visible attribution. Obtain that partnership before enabling AdSense on an IGDB-enriched build. Set `DOSTEST_IGDB_COMMERCIAL_APPROVED=true` in the production build only after it is confirmed. The build otherwise stops when AdSense and IGDB data are both enabled.

### Prototype checks

Tests used headless Chrome 156 on Windows and its simulated touchscreen. Wolfenstein 3D entered episode 1, produced audio samples and loaded a named slot after reopening. X-COM installed from the supplied media, placed a base in the Geoscape and loaded a saved campaign after reopening. Scorched Earth fired a shot and restored a `.SAV` file to a playable round after reopening. All three exported backups and accepted them in separate browser profiles. In the Worms demo, simulated touch selected both teams, confirmed the landscape and fired a shot. The demo produced audio samples. Fullscreen entered and exited in desktop Chrome.

For the Wikidata expansion, a new headless Chrome check confirmed the 2,496-entry count, 24-card pagination, search, catalogue detail page, player filter and featured player page on the local production build. It did not retest DOS gameplay or physical Android input.

The owner-only private Site preview includes the four supplied `.jsdos` test bundles so a signed-in owner can launch them directly. Those binaries are present only in the separate Site source and deployment, not this GitHub repository. Unsigned requests to the earlier preview homepage and catalogue returned HTTP 401. The individual gameplay and persistence checks above were exercised on the local build. Gameplay and saving on the deployed origin, physical Android, Scorched Earth and X-COM audio, and the APK flow remain to be tested.

## Cloudflare deployment

- Connect the GitHub repository to Cloudflare Pages, use `npm run build` as the build command and `dist` as the output. The Free plan documents 500 builds per month, 20,000 files and a 25 MiB maximum per asset. [Pages limits](https://developers.cloudflare.com/pages/platform/limits/)
- For a private test, secure preview deployments with Cloudflare Access. The preview switch covers preview URLs. Secure the project’s `pages.dev` production address and any custom domain separately if they resolve to the same build. Verify in a clean browser that an unauthorised visitor cannot retrieve the page or game assets. [Preview access](https://developers.cloudflare.com/pages/configuration/preview-deployments/#customize-preview-deployments-access) · [Production address access](https://developers.cloudflare.com/pages/platform/known-issues/#enable-access-on-your-pagesdev-domain)
- R2 Standard includes 10 GB-month, 1 million Class A and 10 million Class B operations per month and free Internet egress. R2 requires a subscription and valid billing setup. Usage above the included allowances can incur charges. Small games can stay on Pages where appropriate. [R2 pricing](https://developers.cloudflare.com/r2/pricing/) · [R2 setup](https://developers.cloudflare.com/r2/get-started/) · [Billing policy](https://developers.cloudflare.com/billing/understand/billing-policy/)
- For licensed public bundles in R2, use HTTPS on an asset hostname and configure CORS with the exact website origins and `GET` and `HEAD`. Supply URLs and permission records in `src/hosted-games.json` keyed by game ID, for example `{ "game-id": { "bundle": "https://assets.example.org/game-v1.jsdos", "permission": "Licence and source record for this edition" } }`. For a private preview, serve assets through the same protected origin or use an authenticated asset endpoint. CORS controls browser access to responses and does not make public objects private. [R2 CORS](https://developers.cloudflare.com/r2/buckets/cors/) · [R2 public buckets](https://developers.cloudflare.com/r2/buckets/public-buckets/)

## AdSense

The private preview serves no ads. The production build can emit the ownership meta tag and `/ads.txt` when `DOSTEST_ADSENSE_PUBLISHER` contains your public `pub-…` ID. Use the public website address in AdSense and request review when the catalogue is complete, cleared for ad-supported distribution and accessible to Google's crawler. Google reviews the whole site and controls approval. [Site connection and review](https://support.google.com/adsense/answer/7584263) · [Publisher policies](https://support.google.com/publisherpolicies/answer/10502938)

The optional manual unit is in the library below the save guide. Game pages, fullscreen, controls and file pickers contain no ad code. Leave site-wide Auto ads off in AdSense. Once your site is ready and its consent messaging is configured and checked, set `DOSTEST_ADSENSE_SLOT` to the manual display unit ID and `DOSTEST_ADSENSE_DOMAIN` to the exact production hostname. Preview and local builds leave the slot off. The live unit uses Google's script and account-configured consent messaging. Verify consent, refusal and withdrawing consent on the public domain before switching on ad traffic. [Gaming page ad placement](https://support.google.com/adsense/answer/2768340) · [Certified consent requirements](https://support.google.com/adsense/answer/13554116)

## Later milestones

After Android Chrome is verified, package the site as a Trusted Web Activity when the final domain and Digital Asset Links are available. Test install, touch and sound, fullscreen, save, relaunch and restore on a physical tablet. Keep its web origin stable to preserve local storage. A WebView uses a different app storage context and requires its own Save and Restore checks.

The Windows installer for Strategic Command: European Theater v1.07 belongs in a separate DOSBox-X / Windows compatibility and performance test. Accounts and cloud saves are a later milestone.
