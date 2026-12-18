# Grace Prayers (WCYE)

Short prayers for real days, for World Changers Youth Experience. Live at **prayer.wcye.org**.

This rebuilds grace-prayers.pages.dev with the same look, and moves the content into a Google Sheet that leaders can manage from inside the app. It follows the same pattern as the Songs, Snacks and Sign-In apps:

- **Google Sheet + Apps Script** (owned by worldchangers.ye@gmail.com) is the backend. The Sheet holds prayers, categories, "Who God says I am" statements, settings and prayer requests.
- **This repo** is the wrapper. It deploys to Azure Static Web Apps, embeds the Apps Script web app, and hosts the narration MP3s and header logos.

```
apps-script/   Code.gs, Seed.gs, ScriptureSeed.gs, Translations.gs, Index.html, Styles.html, App.html, appsscript.json   (mirror of the Apps Script project)
data/          prayers-seed.json            (starter content: 10 categories, 35 prayers, 16 identity statements)
               scriptures-seed.json         (CDM Prayer Center scripture list: 21 topics, 138 scriptures, WEB text)
               scripture-changes.md         (corrections made when importing the CDM list)
site/          Azure Static Web App root: index.html wrapper, audio/, logos, staticwebapp.config.json
scripts/       Get-PrayerAudio.ps1 / get-prayer-audio.sh   (download the MP3s and logos from the original site)
.github/       Azure SWA deploy workflow
```

## What people can do

- **Everyone:** prayer of the day, **Bible translation switcher** on every verse, **Pray about** grid with prayer topics and scripture topics (the CDM Prayer Center list) together, search, read aloud (recorded voice, or the device voice), save favorites on their phone, share, copy, **email** (sent from the app to any address, or through their own mail app) and **print** any prayer, statement or scripture, light/dark mode, and send a prayer request.
- **Leaders** (Leader sign-in link at the bottom of the home page, or `/#/admin`, with the PIN):
  - **Add, edit, hide or delete** prayers, "Who God says I am" statements, categories, scriptures and scripture topics. Changes show on the site right away.
  - **Requests:** see new requests, update status (New, Praying, Called back, Closed), record who handled it and notes, **email** a request to a team member, **print** one request or the whole list, and delete.
  - **Settings:** request inbox, team name, title, tagline, logo and audio addresses, and the leader PIN.

## Apps Script project

- Project: **Grace Prayers (WCYE)** in worldchangers.ye@gmail.com. It's a standalone project that opens the Sheet by `SHEET_ID` at the top of `Code.gs`.
- `setupScriptures()` adds the Scripture Topics and Scriptures tabs and loads the CDM list (only fills empty tabs).
- `setup()` (run once) creates the tabs, loads the starter content, and generates a 6-digit leader PIN in the Settings tab (`AdminPin`). Re-running it only fills empty tabs.
- Deploy as **Web app**: execute as **Me**, access **Anyone**. After changing code, use **Deploy → Manage deployments → Edit → New version** so the same URL keeps working.
- Content edited directly in the Sheet shows on the site within about a minute. Edits made in the leader tools show immediately.

## Wrapper and Azure

1. Put the Apps Script `/exec` URL into `site/index.html` (`APPS_SCRIPT_URL`).
2. Run `pwsh ./scripts/Get-PrayerAudio.ps1` (or the `.sh`) to download the 35 narration MP3s (~13 MB) into `site/audio` and the two logos into `site/`, then commit them. Until then, read-aloud uses the device voice and the header shows the small mark.
3. Create an Azure Static Web App (Free) linked to this repo, app location `/site`, no build. If Azure adds its own workflow file, delete `.github/workflows/azure-static-web-apps.yml`. Otherwise add the deployment token as the repo secret `AZURE_STATIC_WEB_APPS_API_TOKEN`.
4. In Azure DNS for wcye.org, add CNAME `prayers` pointing to the SWA hostname, then add `prayer.wcye.org` as a custom domain.

## Sheet tabs

| Tab | Notes |
|---|---|
| Prayers | Paragraphs separated by a blank line. **Section** adds a heading inside a category (the Mental Health "Trauma" group). **More Verses**: one per line, `Reference \| text`. **Has Audio** = TRUE only if `site/audio/<Id>.mp3` exists. **Active** = FALSE hides it. |
| Identity | "Who God says I am" statements. No recordings, so the device voice reads them. |
| Categories | Icons: home, wind, cloud, level, refresh, users, heart, book, shield, check. Colors exist for the original ten Ids. **Note Links**: `call 988 \| tel:988`. |
| Requests | Private. Share the Sheet only with people who should see requests. |
| Scripture Topics / Scriptures | From the CDM Prayer Center Training Guide (Sept 2026). One row per scripture: Topic Id, Reference, Summary, Verse Text (WEB). See `data/scripture-changes.md` for corrections. |
| Verse Cache | Hidden. Stored KJV and BSB text for the app's references (filled by `warmTranslations()`). |
| Settings | `RequestEmail` is where new requests are emailed. `ShareEmail` (On/Off) and `ShareEmailDailyLimit` control Email buttons (see below). `AdminPin` is the leader PIN and is never sent to the public page. |

Verse text is the World English Bible (public domain), the same as the original. The prayer of the day uses the same daily pick as the original site.

## Bible translations

Each verse has translation buttons that swap the text in place (no new window). The reader's choice is remembered on their phone and is also used for copy, email, print and read-aloud.

| Code | Source | Key needed |
|---|---|---|
| WEB | Stored in the Sheet (default) | No |
| KJV, BSB | bible-api.com, stored permanently in the hidden Verse Cache tab | No |
| NIV, NLT, MSG | API.Bible (rest.api.bible) | Script Property `APIBIBLE_KEY` |
| ESV | Crossway ESV API (non-commercial; notice and esv.org link shown) | Script Property `ESV_API_KEY` |

- Add keys in Apps Script → **Project Settings → Script Properties**. A translation stays hidden until its key is set; the list refreshes within about a minute.
- Licensed text (NIV, NLT, MSG, ESV) is fetched on demand, cached for 6 hours, never written to the Sheet, and shown with its copyright notice.
- Only references that appear in the app can be fetched (max 40 per call).
- `testTranslations()` logs a sample verse from each translation. `warmTranslations()` stores all KJV/BSB text (paced for bible-api.com's rate limit; rerun if it stops at the 5-minute guard).
- Settings: `TranslationSwitch` sets which buttons show and their order (default `WEB, KJV, BSB, NIV, NLT, MSG, ESV`). `TranslationLinks` adds Bible Gateway link buttons for other versions (default `NLT, AMP, EASY`; codes already in the switch aren't repeated).
- Tyndale's own NLT API shuts down Jan 1, 2027, so NLT comes through API.Bible.

## Email from the app

Email buttons open a form: the reader types up to 5 addresses, plus an optional name and a short note (300 characters, links removed). The app sends it from the ministry Gmail account. The server builds the message from the item's Id, so only app content can be sent. Each recipient gets their own copy, and verses use the reader's chosen translation, with its notice.

- **Limits:** `ShareEmailDailyLimit` per day (default 60), 15 sends per 10 minutes, and 10 of Gmail's ~100 daily emails kept back for prayer requests. When a limit is reached, the reader is told to tap **Open my email app**, which works as before.
- `ShareEmail` = Off makes Email buttons open the reader's own mail app instead.

## Pray about

Scripture topics show in the home **Pray about** grid next to the prayer topics, in A–Z order. Each one opens a list page like a prayer topic. A scripture topic with the same name as a prayer topic (for example **Salvation**) shows as a **Scriptures** section on that prayer topic's page instead of a second tile. The `TopicMerges` setting combines others: `scripture-topic-id = prayer-topic-id` shows it on that prayer topic's page, and `scripture-topic-id = scripture-topic-id` shows it as a section of the other scripture topic (default: `family-issues-loved-ones-children = family, healing-barren-womb = healing, overcoming-fear-and-worry = fear, deliverance-mentally-disturbed = mental, marriage = relationships, singles-finding-a-mate = relationships`). Scripture topic icons and colors are picked from words in the title.
