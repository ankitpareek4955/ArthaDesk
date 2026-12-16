export interface PreprocessedOcrImage {
  processedDataUrl: string;
  originalPreviewUrl: string;
  isDarkThemeDetected: boolean;
  avgLuminance: number;
  width: number;
  height: number;
}

/**
 * Prepares any trading app screenshot (dark/light theme, web/mobile, faint green/red/grey text)
 * for high-accuracy Tesseract OCR:
 * 1. Samples average luminance & auto-inverts dark mode screenshots (dark-on-light).
 * 2. Upscales small screenshots 2× up to 2600px maxWidth with smooth interpolation.
 * 3. Boosts color-channel contrast & stretches greyscale so faint green/red/grey rows become sharp black ink on pure white.
 */
export function preprocessImageForOcr(
  fileOrBlob: Blob,
): Promise<PreprocessedOcrImage> {
  return new Promise((resolve, reject) => {
    const originalPreviewUrl = URL.createObjectURL(fileOrBlob);
    const img = new Image();

    img.onload = () => {
      try {
        const srcW = Math.max(1, img.width);
        const srcH = Math.max(1, img.height);

        // Upscale 2× up to 2600px maxWidth so small decimal prices & lot numbers stay crisp
        const scale =
          srcW < 1300
            ? Math.min(2, 2600 / srcW)
            : srcW > 2600
              ? 2600 / srcW
              : 1;
        const targetW = Math.max(1, Math.round(srcW * scale));
        const targetH = Math.max(1, Math.round(srcH * scale));

        const canvas = document.createElement("canvas");
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) {
          reject(new Error("Canvas 2D context unavailable for OCR."));
          return;
        }

        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(img, 0, 0, targetW, targetH);

        const imageData = ctx.getImageData(0, 0, targetW, targetH);
        const data = imageData.data;
        const totalPixels = targetW * targetH;

        // Pass 1: Sample average luminance across pixels (stride by 4 pixels for speed on huge images)
        let lumSum = 0;
        let sampleCount = 0;
        for (let i = 0; i < data.length; i += 16) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          lumSum += 0.299 * r + 0.587 * g + 0.114 * b;
          sampleCount += 1;
        }
        const avgLuminance = sampleCount > 0 ? lumSum / sampleCount : 200;
        const isDarkThemeDetected = avgLuminance < 128;

        // Pass 2: Invert dark themes -> light, blend saturation-aware channel minimum so green/red text stays dark
        const lumBuf = new Float32Array(totalPixels);
        let pMin = 255;
        let pMax = 0;

        for (let p = 0, i = 0; p < totalPixels; p += 1, i += 4) {
          let r = data[i];
          let g = data[i + 1];
          let b = data[i + 2];

          if (isDarkThemeDetected) {
            r = 255 - r;
            g = 255 - g;
            b = 255 - b;
          }

          const lum = 0.299 * r + 0.587 * g + 0.114 * b;
          // Saturated colored ink (e.g. bright green profit or red loss on white) has a very dark opposite channel
          const minCh = Math.min(r, g, b);
          const inkVal = 0.52 * lum + 0.48 * minCh;

          lumBuf[p] = inkVal;
          if (p % 8 === 0) {
            if (inkVal < pMin) pMin = inkVal;
            if (inkVal > pMax) pMax = inkVal;
          }
        }

        // Pass 3: Adaptive contrast stretch + background whitening to eliminate faint card borders/grid lines
        const span = Math.max(40, pMax - pMin);
        const lowCut = pMin + span * 0.04;
        const highCut = Math.min(250, pMin + span * 0.88);
        const stretchSpan = Math.max(30, highCut - lowCut);

        for (let p = 0, i = 0; p < totalPixels; p += 1, i += 4) {
          let norm = ((lumBuf[p] - lowCut) / stretchSpan) * 255;
          if (norm > 218) {
            // Suppress light card backgrounds and subtle border lines to pure white
            norm = 255;
          } else if (norm < 155) {
            // Deepen dark & colored/grey numbers into sharp black ink
            norm = Math.max(0, norm * 0.62);
          } else {
            norm = Math.min(255, Math.max(0, norm));
          }
          const v = Math.round(norm);
          data[i] = v;
          data[i + 1] = v;
          data[i + 2] = v;
          data[i + 3] = 255;
        }

        ctx.putImageData(imageData, 0, 0);
        const processedDataUrl = canvas.toDataURL("image/png");

        resolve({
          processedDataUrl,
          originalPreviewUrl,
          isDarkThemeDetected,
          avgLuminance: Math.round(avgLuminance),
          width: targetW,
          height: targetH,
        });
      } catch (err) {
        URL.revokeObjectURL(originalPreviewUrl);
        reject(err);
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(originalPreviewUrl);
      reject(new Error("Could not decode uploaded screenshot image."));
    };

    img.src = originalPreviewUrl;
  });
}
