/**
 * Shrinks a chosen photo before uploading: at most 800 px, saved as JPEG.
 * iPhone photos are large (often over the 3 MB limit) and sometimes HEIC; the phone can
 * decode them, so what we upload is always a small, ordinary JPEG.
 */
const MAX_SIDE = 800;

export const shrinkPhoto = async (file: File): Promise<File> => {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image(); // respects the photo's rotation
    img.src = url;
    await img.decode();
    const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.fillStyle = '#fff'; // transparent PNGs become white, not black
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.85));
    return blob ? new File([blob], 'photo.jpg', { type: 'image/jpeg' }) : file;
  } catch {
    return file; // can't be read here: let the server explain what's wrong
  } finally {
    URL.revokeObjectURL(url);
  }
};
