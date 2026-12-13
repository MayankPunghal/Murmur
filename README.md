<div align="center">

<a href="https://mayankpunghal.github.io/Murmur/"><img src="docs/banner.png" alt="Murmur: turn any EPUB or PDF into an audiobook with private, on-device AI voices" width="100%"></a>

# Murmur: private audiobooks from any EPUB or PDF

**Real chapters, no table of contents or page numbers. A voice you choose. Runs entirely on your phone, offline. No subscription, no cloud, no account.**

[![Stars](https://img.shields.io/github/stars/MayankPunghal/Murmur?style=for-the-badge&color=ffb340&labelColor=111111)](https://github.com/MayankPunghal/Murmur/stargazers)
[![Latest release](https://img.shields.io/github/v/release/MayankPunghal/Murmur?style=for-the-badge&color=ffb340&labelColor=111111)](https://github.com/MayankPunghal/Murmur/releases/latest)
[![License: MIT](https://img.shields.io/github/license/MayankPunghal/Murmur?style=for-the-badge&labelColor=111111)](LICENSE)
[![Build](https://img.shields.io/github/actions/workflow/status/MayankPunghal/Murmur/release.yml?style=for-the-badge&label=Build&labelColor=111111)](https://github.com/MayankPunghal/Murmur/actions/workflows/release.yml)
![PWA](https://img.shields.io/badge/PWA-Android%20%7C%20iOS%20%7C%20desktop-ff7a3d?style=for-the-badge&labelColor=111111)
![On-device AI](https://img.shields.io/badge/AI-100%25%20on--device-3ddc97?style=for-the-badge&labelColor=111111)
![Kokoro](https://img.shields.io/badge/Voices-Kokoro%2082M-7c5cff?style=for-the-badge&labelColor=111111)

**[▶ Open the app](https://mayankpunghal.github.io/Murmur/)** &nbsp;·&nbsp; **[⚡ Quick start](#quick-start)** &nbsp;·&nbsp; **[✨ Features](#what-you-get)** &nbsp;·&nbsp; **[🎙 Voices](#voices-tone-and-pronunciation)** &nbsp;·&nbsp; **[🛠 Develop](#development)**

<br>

<img src="docs/hero.png" alt="Murmur screenshots: chapter list, Now Playing, follow-along text and the voice picker" width="100%">

</div>

**Murmur** is a free and open-source audiobook maker that turns your own **EPUB** and **PDF** files into audiobooks, using an AI text-to-speech model that runs **on your device**. It is an installable web app (PWA) for Android, iOS and desktop, built as a private alternative to subscription "listen to any document" apps. It understands book structure, so it reads the chapters and skips the contents page, copyright notice, footnotes, running headers and page numbers. Licensed under the [MIT License](LICENSE).

It is the mirror image of [Holler](https://github.com/MayankPunghal/holler): Holler turns your voice into text on your own machine, Murmur turns text into a voice on your own phone.

> ⭐ **If Murmur gets a book you own into your ears, please [star the repo](https://github.com/MayankPunghal/Murmur). It is the best way to help other people find it.**

---

## See it work

<table align="center">
  <tr>
    <td align="center" valign="top" width="25%"><img src="docs/screenshots/import.png" alt="Import: the chapters that will be read and the sections left out automatically" width="200"><br><b>Import</b><br><sub>Shows what it will read and what it skipped, and why.</sub></td>
    <td align="center" valign="top" width="25%"><img src="docs/screenshots/review-chapters.png" alt="Review chapters: tick or untick any section" width="200"><br><b>Review chapters</b><br><sub>One tap to include or skip any section.</sub></td>
    <td align="center" valign="top" width="25%"><img src="docs/screenshots/scrub.png" alt="Dragging the progress bar shows the sentence you will land on" width="200"><br><b>Scrub like a file</b><br><sub>Drag the bar and see the sentence you will land on.</sub></td>
    <td align="center" valign="top" width="25%"><img src="docs/screenshots/go-to-page.png" alt="Go to page" width="200"><br><b>Jump by page</b><br><sub>Printed page numbers when the book has them.</sub></td>
  </tr>
  <tr>
    <td align="center" valign="top"><img src="docs/screenshots/follow-along.png" alt="Follow-along text with the current sentence highlighted" width="200"><br><b>Follow along</b><br><sub>The spoken sentence is highlighted. Tap any line to jump.</sub></td>
    <td align="center" valign="top"><img src="docs/screenshots/voices.png" alt="Voice picker with previews" width="200"><br><b>Pick a voice</b><br><sub>27 voices, each with a preview button.</sub></td>
    <td align="center" valign="top"><img src="docs/screenshots/speed.png" alt="Playback speed sheet" width="200"><br><b>Speed</b><br><sub>0.5× to 3.5× with natural pitch.</sub></td>
    <td align="center" valign="top"><img src="docs/screenshots/settings.png" alt="Settings: voice, delivery presets and sliders" width="200"><br><b>Delivery</b><br><sub>Presets, pace, pitch, warmth and pauses.</sub></td>
  </tr>
</table>

<sub>Captured from the app with the sample book included in this repo (a short fictional story). Screenshots use a placeholder test voice so they could be recorded without the model download; the real app uses the Kokoro voices.</sub>

---

## Why Murmur instead of a cloud reader app?

| | **Murmur** | Typical cloud "read any document" apps |
|---|:---:|:---:|
| Price | **Free, MIT licensed** | Often a subscription for the better voices |
| Where the speech is made | **On your phone** | On their servers |
| Your books leave the device | **Never** | Usually uploaded |
| Works offline | **Yes, after a one-time ~92 MB voice download** | Rarely |
| Skips contents, copyright, footnotes, headers and page numbers | **Automatically, and you can override it** | Varies |
| See exactly what is skipped, and why | **Yes** | No |
| Seek by dragging, by page number or by tapping text | **All three** | Varies |
| Tone, pitch, pauses, second voice for dialogue, pronunciation rules | **Yes** | Limited |
| Source code | **Open, read and change every line** | Closed |
| Platforms | Android, iOS and desktop as an installable web app | Usually native apps |

Honest trade-offs: Murmur is a web app, not a store app. On iOS the system limits background audio for web apps more than Android does. Voice quality comes from a small open model (Kokoro, 82M parameters), which is very good for its size but is not a studio recording, and it will occasionally stumble on invented names (see [Pronunciation](#voices-tone-and-pronunciation)). If you want a human narrator, buy the audiobook. If you want your own EPUB and PDF library read aloud, privately, for free, use Murmur.

Other apps are trademarks of their owners. Murmur is an independent project and is not affiliated with them.

---

## Quick start

You need: a phone or computer with a modern browser, and your books as `.epub` or `.pdf` files (DRM-free). No account and no server.

| | Step | Time |
|:--:|---|:--:|
| **1** | **Open the app.** Go to **[mayankpunghal.github.io/Murmur](https://mayankpunghal.github.io/Murmur/)**. On Android Chrome tap **⋮ → Install app**. On iPhone use **Share → Add to Home Screen**. | 1 min |
| **2** | **Install the voice.** Tap **Install** on the Home screen (or in Settings). It downloads the voice model once (~92 MB) and keeps it on the device. | 1-3 min |
| **3** | **Add a book and press play.** Tap **+**, choose an EPUB or PDF (from Files, Downloads or Google Drive), then **Play**. Tap the download button on the book page if you want it pre-rendered for instant, gapless playback. | 1 min |

No book handy? Tap **Try the sample book** on the empty Home screen.

Stuck? See [Troubleshooting](#troubleshooting) or [open an issue](https://github.com/MayankPunghal/Murmur/issues/new).

---

## What you get

- **It reads the book, not the clutter.** Murmur finds the real chapters and skips the cover, title page, table of contents, copyright, dedication, acknowledgments, index, endnotes and "also by" pages. In PDFs it also removes running headers and footers, page numbers, footnotes and figure captions, joins hyphenated words and handles two-column pages. Everything it skipped is listed with the reason, and you can switch any section back on.
- **Listen like a real audio file.** Drag the progress bar (a bubble shows the sentence you will land on), skip 15 / 30 seconds, jump chapters, go to a **page number**, or tap a sentence in the text view. The bar also shows which parts are already rendered.
- **Live, or ready in advance.** Press play and it speaks while it prepares the next sentences. Or pre-render a chapter or the whole book and playback is gapless with zero warm-up, fully offline. Murmur can also quietly keep the next few chapters ready while you listen.
- **Built-in reader.** Read the book as text, with paged or scrolling layout, four themes (dark, black, sepia, light), three fonts, size, line spacing, margins and justification. Tap the page edges or swipe to turn pages. Press play and the sentence being spoken is highlighted while pages turn with the voice. Double-tap any sentence to listen from there, and reading ahead on your own moves the audio position too. The player's Text view is the same reader. What you see is exactly what is read, so you can check accuracy yourself.
- **Voice, tone and pace.** 27 voices, five delivery presets (Narrator, Calm, Brisk, Dramatic, Study) plus a **Deep narrator** preset, narration pace, **pitch** independent of speed, warmth and clarity EQ, four separate pause lengths, a second voice for **dialogue**, and a **pronunciation dictionary**.
- **Speed 0.5× to 3.5×** with pitch-preserving time-stretching, so fast listening still sounds natural.
- **Sleep timer** (minutes or end of chapter) with a gentle fade-out, **resume where you stopped**, lock-screen and headset controls, and listening stats.
- **Voice storage.** Download every voice for fully offline use, or delete the model and any single voice from Settings.
- **Convert the whole library overnight.** One button in Library renders every book in turn, keeps the screen awake, and resumes if the app was closed.
- **Android app (optional).** A native wrapper adds a foreground service so overnight conversion survives a locked screen, and a one-tap scan of the whole phone for books. See [Android app](#android-app).
- **Many formats.** EPUB and PDF, plus Word (`.docx`), FB2, HTML, Markdown and plain text (including Project Gutenberg files).
- **Find books for you.** Pick a folder and Murmur scans it, subfolders included, and lists every book it finds with EPUBs first. Tick the ones you want and import them in one go.
- **Share to Murmur.** Share a book from another app straight into the library, or open book files with it on supported devices.
- **Private by construction.** No accounts, no analytics, no tracking. The only network request is the one-time voice download.

Not built yet: word-level highlighting, OCR for scanned PDFs, compact audio storage and bring-your-own-voice. See [Roadmap](#roadmap).

---

## How it decides what to read

Murmur combines several signals, strongest first, so one wrong guess does not skip a real chapter:

1. **What the book says about itself.** EPUB structure tags (`epub:type`), the navigation document, the OPF guide, and PDF bookmarks.
2. **Titles.** "Contents", "Copyright", "Index", "Acknowledgments", "Also by…", "Notes" and friends. "Prologue", "Foreword", "Introduction" and "Epilogue" are kept, because they are part of the story.
3. **File names** inside the EPUB (`toc.xhtml`, `copyright.xhtml`).
4. **The text itself.** A page that is mostly links or dotted leaders is a contents page; a page full of ISBNs and "all rights reserved" is a copyright page; a page of short lines ending in page numbers is an index.

In PDFs, a line that repeats in the top or bottom margin on many pages is a running header or footer; lone numbers in the margin are page numbers; smaller text at the bottom that starts with a number is a footnote. All of this is covered by unit tests against a deliberately messy sample EPUB and PDF (`npm test`).

---

## Voices, tone and pronunciation

Murmur uses **[Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M)**, an open text-to-speech model (Apache-2.0), running through [ONNX Runtime Web](https://onnxruntime.ai/) in a background worker, on WebAssembly with multiple threads or on the GPU where available.

- **27 voices**, American and British, female and male, each with a preview button. For a warm all-rounder try **Heart**. For a classic British narrator try **George** or **Emma**. For deep and weighty try **Fenrir**, **Onyx** or **George**.
- **Delivery presets** set pace, pitch, warmth, clarity and pauses in one tap. **Deep narrator** picks George and lowers and slows the delivery.
- **Pace vs. speed.** *Narration pace* changes how the voice speaks and is baked into the audio (so it is re-prepared). *Playback speed*, *pitch*, *warmth*, *clarity* and *pauses* apply instantly and never re-render anything.
- **Dialogue voice.** Turn it on and quoted speech is read by a second voice.
- **Pronunciation dictionary.** Tell Murmur how to say a name: `Hermione` → `Her-my-oh-nee`, `Nguyen` → `Win`. It applies to every book and only the affected sentences are re-rendered.
- **Automatic clean-up** before speaking: `Mr.` becomes "Mister", `i.e.` becomes "that is", `Chapter XIV` becomes "Chapter 14", `Henry VIII` becomes "Henry the eighth", footnote markers vanish and URLs are read sensibly.

**About real people's voices.** Murmur does not ship, and does not support, imitations of real people's voices. If you want to use a voice, it should be one you have the right to use. A bring-your-own-voice option for voices you own or are licensed to use is on the [roadmap](#roadmap).

### How accurate is it?

Murmur never rewrites, summarises or "improves" the text: what is spoken is what is in the book, with only the mechanical clean-up above, and every sentence is shown on screen. No speech model is perfect on invented names and rare words, which is exactly what the pronunciation dictionary is for. Voice quality varies by voice; the picker marks the highest-rated ones.

---

## Getting books in

| Source | How |
|---|---|
| **Find books on this device** | **+ → Scan a folder.** Pick a folder such as Books or Documents. Murmur lists every book inside it and marks the ones you already have. Chrome and Edge on Android and desktop can scan in place. Other browsers fall back to the folder upload dialog. |
| **Files, Downloads, Google Drive** | **+ → Choose files.** On Android the picker includes Drive. Tip: tap the picker's search icon and type `.epub` to list every EPUB on the phone. |
| **Share from another app** | Install Murmur, then use **Share** on a book file and pick Murmur. |
| **Open with** | On devices that support PWA file handling, open an `.epub` or `.pdf` with Murmur. |
| **Google Play Books** | There is no way for any app to read Play Books content. Purchased books are DRM-locked. Books you uploaded yourself can be exported from Play Books and added here. |

**Limits.** A web app cannot silently crawl the whole phone. Chrome also refuses to hand over the Downloads folder or the storage root, so scan a subfolder or use the picker's search. Kindle formats (`.mobi`, `.azw3`, `.kfx`) and comics are not readable; convert them to EPUB with Calibre first. Scanned PDFs (pictures of pages) have no text to read. Run OCR on them first.

---

## FAQ

**Is Murmur really free?** Yes. It is MIT licensed, with no premium tier and no ads.

**Does it need the internet?** Only once, to download the voice model (~92 MB). After that, reading, voices and playback all work offline, and the app itself installs for offline use.

**Is my data private?** Your books, the audio and your settings stay on your device. There is no analytics, no account and no server.

**How much space does it use?** The app and voice are about 140 MB. Pre-rendered audio is stored as 16-bit PCM, roughly 170 MB per hour. You can see usage and clear it any time in Settings.

**How fast is it on my phone?** It depends on the phone. Settings shows a live "× real-time" figure for your device, so you can see whether it keeps ahead of playback. If it ever falls behind, pre-render the chapter first.

**Does it work with the screen off?** On Android, yes: audio keeps playing with lock-screen controls. Pre-rendering first is the most reliable. On iOS, background audio for web apps is more limited.

**Can it read Play Books purchases or DRM-protected books?** No. Murmur only reads files you can open freely.

**Can I use my own voice or a voice I have a licence for?** Not yet. It is planned. See the [Roadmap](#roadmap).

**Why a web app?** One codebase for Android, iOS and desktop, no store, no install friction, and updates arrive automatically.

---

## How it works

```
 EPUB / PDF ─►  structure-aware parser  ─►  chapters + clean text      (IndexedDB)
                                               │
                    normalise · split into sentences · (dialogue)
                                               │
        ┌──────────────────────────────────────┴───────────────────────────────┐
        ▼                                                                      ▼
  Kokoro TTS (Web Worker)  ─►  trim · loudness-match  ─►  per-sentence audio cache
        ▲                                                                      │
   priority queue: playing now ▸ coming up ▸ background render                 ▼
                                                    Web Audio player ─► pitch / speed
                                                    (gapless, EQ, pauses)   (time-stretch)
                                                              │
                                                  media element + MediaSession
                                                  (background play, lock screen)
```

Audio is cached **per sentence**, keyed by the text, voice, pace and model. Changing speed, pitch, EQ or pauses re-uses the cache, and a dictionary change only re-renders the sentences it touches. A chapter is a **timeline of sentences**, which is why seeking works the same whether or not the audio exists yet.

| Layer | Where |
|---|---|
| EPUB parsing, table of contents split, footnotes and page breaks | [`src/lib/epub.js`](src/lib/epub.js) |
| PDF layout analysis: columns, headers, footers, footnotes, hyphenation | [`src/lib/pdf.js`](src/lib/pdf.js) |
| Chapter vs. front/back matter classifier | [`src/lib/classify.js`](src/lib/classify.js) |
| Speech clean-up, sentences, dialogue, pronunciation | [`src/lib/text.js`](src/lib/text.js) |
| Voice worker and priority queue | [`src/lib/tts/`](src/lib/tts) |
| Cache, chapter plans, offline renderer | [`src/lib/synth.js`](src/lib/synth.js), [`src/lib/db.js`](src/lib/db.js) |
| Gapless timeline player, time-stretch | [`src/lib/player.js`](src/lib/player.js), [`src/lib/wsola.js`](src/lib/wsola.js) |
| Interface | [`src/ui/`](src/ui), [`src/styles/app.css`](src/styles/app.css) |

---

## Privacy and security

- Books, text, audio and settings live in your browser's storage on your device. Nothing is uploaded.
- The only outbound request is the one-time download of the voice model from Hugging Face. After that Murmur works with the network off.
- No accounts, no analytics, no ads, no third-party scripts. Fonts and the speech runtime are served from the app itself.
- The service worker adds the cross-origin isolation headers needed for multi-threaded speech, and caches the app for offline use.

---

## Troubleshooting

| Problem | What to do |
|---|---|
| **"Voice engine failed to load"** | The model download needs the internet once. Check your connection and tap **Retry**. Meanwhile, **Settings → Instant system voice** lets you listen using your phone's built-in voices. |
| **Playback stutters or says "Preparing audio…"** | Your phone is generating slower than it plays. Pre-render the chapter (download button on the book page), lower the speed, or choose the **Compact** quality. |
| **A chapter is missing, or junk is being read** | Open the book, tap the pencil, and tick or untick sections. **Reset to automatic** undoes your changes. |
| **A name sounds wrong** | **Settings → Pronunciation dictionary**, then spell it the way it sounds. |
| **PDF says it has no text** | It is a scan. Run OCR on it, then import again. |
| **Audio stops when the screen locks (iPhone)** | iOS limits web-app audio in the background. Pre-render the book first and keep the app in the foreground. |
| **It will not install** | Use Chrome on Android, or Safari **Share → Add to Home Screen** on iPhone. The page must be served over HTTPS. |

---

## Development

```bash
git clone https://github.com/MayankPunghal/Murmur
cd Murmur
npm install          # also copies the speech runtime into public/ort
npm run dev          # http://localhost:5173
```

Add `?engine=mock` to the URL to use a tiny placeholder voice, so you can work on the app without downloading the model.

```bash
npm test             # EPUB, PDF and other format parsers, text engine, audio DSP
npm run build        # production build with the service worker
npm run preview      # serve the build
```

| Script | What it does |
|---|---|
| `scripts/make-sample-epub.mjs`, `make-sample-pdf.mjs` | Builds the deliberately messy sample books in `samples/` used by the tests |
| `scripts/docs-art.mjs` | Rebuilds the README banner and hero from the screenshots |
| `scripts/icons.mjs` | Regenerates the app icons |

### Releases and hosting

Every push to `main` runs [`release.yml`](.github/workflows/release.yml): tests, build, next version number, a tagged GitHub Release with the build attached, then a deploy to GitHub Pages. A commit title starting with `feat` bumps the minor version, a title containing `BREAKING` bumps the major version, anything else bumps the patch. Pull requests and branches run [`ci.yml`](.github/workflows/ci.yml). Set **Settings → Pages → Source** to **GitHub Actions** once. The app is plain static files, so any HTTPS host works.

### Credits

[Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) (Apache-2.0) and [kokoro-js](https://github.com/hexgrad/kokoro) · [Transformers.js](https://github.com/huggingface/transformers.js) and [ONNX Runtime Web](https://onnxruntime.ai/) · [PDF.js](https://mozilla.github.io/pdf.js/) · [JSZip](https://stuk.github.io/jszip/) · [Preact](https://preactjs.com/) · [Vite](https://vitejs.dev/) · Inter and Literata fonts.

---

## Android app

Grab the APK (named `Murmur-1.0.N.apk`) from the [android-latest release](https://github.com/MayankPunghal/Murmur/releases/tag/android-latest), open it on the phone and allow installs from your browser. It is the same app in a native shell, plus:

- **Overnight conversion that keeps running.** A foreground service with a notification and a CPU wake lock keeps the process alive when the screen turns off. The app also asks Android to exempt it from battery optimisation.
- **Scan this phone.** With "All files access" allowed, one tap lists every EPUB, PDF and other book in shared storage.

The APK is debug-signed, so it is for sideloading only, not for the Play Store. Build it yourself with `npm run build && npx cap sync android && cd android && ./gradlew assembleDebug`. Native code is in `android/app/src/main/java/app/murmur/reader/`.

## Roadmap

- [ ] **Bring your own voice**: add voices you own or are licensed to use, with a consent check
- [ ] **Word-level highlighting** in the follow-along view
- [ ] **OCR** for scanned PDFs
- [ ] **Compact audio storage** (Opus) to cut rendered audio to a fraction of its size
- [ ] **More languages** as voice models allow
- [ ] **Bookmarks and notes** while listening
- [ ] **Export a whole book** as chapter audio files

Ideas and bug reports are welcome in [Issues](https://github.com/MayankPunghal/Murmur/issues).

## Contributing and license

Pull requests are welcome. Please run `npm test` and `npm run build` first. Murmur is released under the [MIT License](LICENSE).
