# vendor/

`jsQR.js` is the optional QR decoder [jsQR](https://github.com/cozmo/jsQR) (Apache-2.0).

Browsers with the built-in `BarcodeDetector` (Chrome on Android and macOS) read QR codes without it.
Others (for example Chrome or Firefox on Windows) need jsQR.

- **GitHub Pages:** the deploy workflow downloads it automatically. Nothing to do.
- **Local copy:** download it once:

```bash
curl -L -o vendor/jsQR.js https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js
```

The file in the repository is a placeholder so the app loads without errors when jsQR is missing.
