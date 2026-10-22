# Journey report

This repository hosts two password-protected reports from the Migration Lab:

| Report | Link |
| --- | --- |
| The EU to UK Irregular Migration Pipeline (journey report) | https://behaviouralinsights.github.io/journey-report/ |
| TikTok reactions to the UK–France pilot (companion report) | https://behaviouralinsights.github.io/journey-report/tiktok/ |

Both reports are encrypted with [staticrypt](https://github.com/robinmoisson/staticrypt)
and share one password. For the password, please contact
`ilja (dot) wagner (at) bit (dot) team`.

"Remember me" is ticked by default on the password page, so readers enter the
password once and can then move between both reports (and every page of the
TikTok report) without being asked again.

The GitHub page is auto-deployed on each push to the `main` branch.

## What's in the repository

| Path | What it is |
| --- | --- |
| `index.html` | The journey report (encrypted) |
| `tiktok/` | The TikTok report, one encrypted file per page |
| `build.mjs` | Builds both reports from the unencrypted sources and encrypts them |
| `theme/` | The journey report's look (colours, type, logos, floating sidebar) applied to the TikTok report, and the "Back to …" button used in both |
| `password_template.html` | The password page: staticrypt's default template with the favicon added and "Remember me" ticked by default |
| `src/` | The unencrypted reports. Gitignored: **never commit this folder**, as the repository is public |

## Updating the reports

```bash
# Install dependencies (adjust the command if not on macOS)
brew install node

# Clone this repo and install staticrypt
git clone https://github.com/BehaviouralInsights/journey-report.git
cd ./journey-report
npm install
```

Put the unencrypted reports in `src/`:

- `src/journey-report.html`: the journey report (a single HTML file)
- `src/tiktok/`: the whole TikTok report folder as delivered (`index.html`,
  `report.html`, `comments.html`, `source-texts/`, `assets/` etc.)

To check how the combined site looks before encrypting it (optional), run
the command below and open http://localhost:8080:

```bash
npm run preview
```

Then build, encrypt and publish:

```bash
npm run build      # asks for the report password
git add -A
git commit -m "chore: update reports"
git push
```

Always run `npm run build` after changing either report: a report that is
copied into the repository without being encrypted will be publicly viewable.

## What the build does

- **Links the reports to each other.** It adds a "Companion report" link to
  both reports' header and sidebar, and to the TikTok report's footer. If a
  report's layout changes so the build can't find where to put a link, it
  stops and says which one.
- **Gives the TikTok report the journey report's look.** `theme/tiktok.css`
  sets the same colours, type, header and tables. The build adds the
  organisations' logos to the header (taken from the journey report), the same
  floating "On this page" sidebar and "Contents" list (each section and its
  sub-headings), and puts quotes that stand on their own paragraph in a quote
  box. The TikTok files in `src/` are left as delivered, so a new version can
  be dropped straight in.
- **Adds a "Back to …" button.** After following a link to another part of
  either report (a post, a comment, a heading), a button in the bottom corner
  returns to where you were reading; the browser's back button does the same.
  Links between the TikTok report's `index.html` and its identical copy
  `report.html` are made to jump within the page instead of reloading.
- **Publishes HTML pages only.** staticrypt can only encrypt HTML, so the TikTok
  report's data files (JSON, TXT, the research bundle ZIP) are left out and
  links to them are removed. Images are embedded into the pages so they are
  encrypted too.
- **Fixes links to sections.** staticrypt shows a page only after decrypting it,
  so browsers don't jump to a `#section` in the URL. `theme/navigation.js`,
  added to every page, does this after decryption.
- **Checks every link** between pages points at a page that exists.
- **Checks the password** against the live journey report before encrypting
  anything, so a typo can't lock readers out, and re-uses the live salt, so
  readers who ticked "Remember me" stay logged in.
- **Checks every published page is encrypted** before replacing `index.html`
  and `tiktok/`.
