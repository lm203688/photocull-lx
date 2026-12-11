# PhotoCull — Microsoft Store Metadata (EN)

> All user-visible store copy is English. Product name: **PhotoCull**. Publisher: **LxStudio**.

## Identity

| Field | Value |
|---|---|
| Product name | PhotoCull — Local photo library triage: dedupe, blur, screenshots |
| Publisher | LxStudio |
| Category | Productivity |
| Age rating | Everyone (E) — no adult content, no data collection beyond local processing |
| Primary language | English (United States) |
| Price tier | Free with optional one-time Pro upgrade ($16 one-time) via Paddle (out-of-band) |

## PWABuilder inputs

| Field | Value |
|---|---|
| App URL | https://lm203688.github.io/photocull-lx/ |
| Web manifest URL | https://lm203688.github.io/photocull-lx/manifest.webmanifest |
| Package name | com.lxstudio.photocull |
| Publisher display name | LxStudio |
| Support URL | https://lm203688.github.io/photocull-lx/ |

## Short description (53 chars, limit 100)

> Local photo library triage: dedupe, blur, screenshots

## Long description

Pick a local photo folder and scan it in your browser for exact duplicates, near-duplicates, blur, and screenshots. Review the keep/delete plan before touching anything, then export an organization report. Optional AI selection with your own key. No servers, no accounts, no telemetry.

**Everything is stored on your device.** No servers, no accounts, no telemetry. AI features use your own key (Google Gemini); requests go directly from your app to that provider — we are not in the middle.

**Free** — no account, no sign-up:
- Scan up to 500 photos per batch
- up to 20 AI generations per month

**Pro (one-time, via Paddle)**: Everything in Free, no monthly limits ($16 once).

**FAQ**

- **Does it upload my photos?** No. The scan runs in your browser on the folder you pick. Nothing is uploaded to us; optional AI selection sends only a small description of each candidate from your browser to your provider.
- **Does it delete anything?** No. PhotoCull only marks photos keep/review/delete in a plan. You review the plan and export it; deletion happens in your own file manager.
- **Does it use AI?** Optionally — AI selection with your own Gemini key. Requests go directly from your browser to Google; we are not in the middle.
- **What does Pro cost?** $16 one-time, no subscription.

## Keywords (8)

photos, photo organizer, dedupe, duplicate photos, blurry, screenshots, photo library, cleanup

## Screenshots (1920×1080, English captions — CAPTURE ON A REAL DEVICE BEFORE SUBMITTING)

| File | Caption |
|---|---|
| `screenshots/01-shot1.png` | Pick a local folder — photos are scanned in your browser, nothing is uploaded |
| `screenshots/02-shot2.png` | Local dedupe: exact duplicates and near-duplicates (perceptual hash) |
| `screenshots/03-shot3.png` | Flag blur and screenshot-style images automatically |
| `screenshots/04-shot4.png` | Optional AI selection from your own key (keep / review / delete per photo) |
| `screenshots/05-shot5.png` | Review the keep/delete plan before you touch anything — nothing is deleted automatically |

## Icons

- 44×44 (store), 50×50, 120×120, 192×192, 512×512 (repo `icons/`, all generated at assembly).
- Design: product icon glyph, no text.

## Legal / privacy URLs (live)

- Privacy policy: https://lm203688.github.io/photocull-lx/pages/privacy.html
- Terms of service: https://lm203688.github.io/photocull-lx/pages/terms.html
- Refund policy: https://lm203688.github.io/photocull-lx/pages/refund.html

## Release notes

v1.0.0 initial release.

## Open item — out-of-band Paddle (O3)

The Pro upgrade is purchased through **Paddle** (out-of-band checkout), not Microsoft IAP. This path is validated live on PicPress Pro and TextLoom (both MSIX + out-of-band Paddle). If certification flags in-app payments, submit the free-tier store build and keep the PWA (with Paddle Pro) as the full version.
