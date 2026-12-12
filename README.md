<div align="center">

# Murmur

**Any EPUB or PDF, read aloud by an AI voice that never leaves your phone.**

Private, offline, studio-quality audiobooks. The mirror image of [Holler](https://github.com/MayankPunghal/holler): Holler turns your voice into text, Murmur turns text into a voice.

</div>

## What it does

- **Reads the book, not the clutter.** Detects real chapters and skips the table of contents, cover, title page, copyright, dedication, acknowledgments, index, endnotes, ads, running headers/footers, page numbers, footnotes and footnote markers. Every skipped section is shown (with the reason) and can be flipped back with one tap.
- **On-device AI voices.** [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) via ONNX Runtime Web (multithreaded WASM, or WebGPU). 27 voices (US/UK, female/male). One ~92 MB download, then fully offline.
- **Scrub like a real audio file.** Drag the progress bar (with a live preview of the sentence you're landing on), jump by page number, tap any sentence in the synced text view, ±15/30 s skips, chapter skips, lock-screen controls.
- **Live or pre-rendered.** Play instantly (it synthesizes ahead of you), or pre-render a chapter / the whole book so playback is gapless with zero warm-up. The scrubber shows which parts are already rendered.
- **Tone, pace and enunciation.** Delivery presets (Narrator, Calm, Brisk, Dramatic, Study), narration pace, pitch (independent of speed), warmth and clarity EQ, four independent pause lengths, a second voice for dialogue, and a pronunciation dictionary ("Hermione → Her-my-oh-nee"). Playback speed 0.5–3.5× with pitch-preserving time-stretch.
- **Sleep timer** (minutes or end of chapter, with fade-out), resume exactly where you stopped, listening stats.
- **PWA.** Installable on Android and iOS, works offline, "Share to Murmur" from other apps, opens `.epub`/`.pdf` files.

## Run it

```bash
npm install
npm run dev          # http://localhost:5173  (?engine=mock uses a tiny demo voice, no model download)
npm test             # parsers, text normalisation, DSP
npm run build && npm run preview
```

Host `dist/` anywhere that serves **HTTPS** (a PWA requirement). The included workflow deploys to GitHub Pages on push to `main`. Open the URL on the phone, then *Install app* / *Add to Home screen*. The first load installs a service worker that adds the headers needed for multithreaded WASM and reloads once.

## How accuracy is protected

Murmur never paraphrases or summarises: the text that is spoken is the text in the book, with only mechanical clean-up (expanding *Mr.*, *Dr.*, *i.e.*, Roman-numeral chapter numbers and regnal numbers, dropping footnote markers, reading URLs sensibly). Every sentence is shown in the text view so you can verify what is being read, and the pronunciation dictionary fixes names. No TTS model is perfect on invented names and rare words, so that dictionary exists for exactly those cases.

## Architecture

| Layer | File(s) |
|---|---|
| EPUB parsing, TOC-aware chapter splitting, footnote/page-break handling | `src/lib/epub.js` |
| PDF layout analysis: columns, header/footer/page-number/footnote removal, de-hyphenation, outline | `src/lib/pdf.js` |
| Chapter vs. front/back-matter classifier (semantics, titles, file names, content) | `src/lib/classify.js` |
| Normalisation, sentence + dialogue segmentation, pronunciation rules | `src/lib/text.js` |
| TTS worker (Kokoro) and priority queue | `src/lib/tts/` |
| Segment cache, chapter plans, offline renderer | `src/lib/synth.js`, `src/lib/db.js` |
| Timeline player (gapless Web Audio, WSOLA time-stretch, MediaSession) | `src/lib/player.js`, `src/lib/wsola.js` |
| UI | `src/ui/`, `src/styles/app.css` |

Audio is cached per sentence, keyed by text + voice + pace + model, so changing playback speed, pitch, EQ and pauses is instant and never re-renders, and edits to the dictionary only re-render the sentences they touch.

## Honest limits

- **Google Play Books** has no API for reading book contents and purchased books are DRM-locked, so no app can import them. Books you uploaded to Play Books yourself can be exported and added here. Anything DRM-free (EPUB/PDF) works.
- **Scanned PDFs** (images of pages) have no text to read; run OCR first.
- Rendered audio is stored as 16-bit PCM (~170 MB per hour). Plenty on a 1 TB phone; compact encoding is a future option.
- iOS limits background audio for web apps more than Android does; pre-render before locking the screen.

## License

MIT
