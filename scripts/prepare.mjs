// Copies the ONNX runtime (served locally so the app never touches a CDN).
import { copyFileSync, mkdirSync } from 'node:fs';
const src = 'node_modules/@huggingface/transformers/dist/';
mkdirSync('public/ort', { recursive: true });
for (const f of ['ort-wasm-simd-threaded.jsep.mjs', 'ort-wasm-simd-threaded.jsep.wasm']) copyFileSync(src + f, 'public/ort/' + f);
console.log('ORT runtime copied');
