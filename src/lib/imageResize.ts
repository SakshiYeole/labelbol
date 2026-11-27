/**
 * Client-side bottle photo resizer for LabelBol.
 * Use cases: Shrinks large mobile camera images in the browser before upload
 * so the longest edge is at most 2048px at JPEG quality 0.9—keeping fine
 * composition print sharp while respecting Cloud Run upload byte limits.
 */

export interface ResizedPhoto {
  imageBase64: string;
  mimeType: 'image/jpeg';
  previewDataUrl: string;
  width: number;
  height: number;
  byteLength: number;
}

export const MAX_IMAGE_EDGE_PX = 2048;
export const JPEG_QUALITY = 0.9;

/**
 * Loads a browser File object into an HTMLImageElement for canvas drawing.
 */
function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not decode selected image file.'));
    };
    img.src = objectUrl;
  });
}

/**
 * Resizes a camera/gallery image File to <= 2048px on its longest side at JPEG
 * quality 0.9 and returns base64 + preview data URL. Never upscales smaller images.
 */
export async function resizeLabelPhoto(file: File): Promise<ResizedPhoto> {
  const img = await loadImageFromFile(file);
  const srcWidth = img.naturalWidth || img.width;
  const srcHeight = img.naturalHeight || img.height;

  if (srcWidth <= 0 || srcHeight <= 0) {
    throw new Error('Selected photo has invalid dimensions.');
  }

  const longestEdge = Math.max(srcWidth, srcHeight);
  const scale = longestEdge > MAX_IMAGE_EDGE_PX ? MAX_IMAGE_EDGE_PX / longestEdge : 1;
  const targetWidth = Math.max(1, Math.round(srcWidth * scale));
  const targetHeight = Math.max(1, Math.round(srcHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser canvas is unavailable for photo resizing.');
  }

  // Fill white backdrop before drawing in case a PNG has transparent margins
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, targetWidth, targetHeight);
  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

  const previewDataUrl = canvas.toDataURL('image/jpeg', JPEG_QUALITY);
  const commaIdx = previewDataUrl.indexOf(',');
  const imageBase64 =
    commaIdx !== -1 ? previewDataUrl.slice(commaIdx + 1) : previewDataUrl;
  const byteLength = Math.floor((imageBase64.length * 3) / 4);

  return {
    imageBase64,
    mimeType: 'image/jpeg',
    previewDataUrl,
    width: targetWidth,
    height: targetHeight,
    byteLength,
  };
}
