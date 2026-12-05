export const inputTypes = ['image/jpeg', 'image/png', 'image/webp'];
const maxAvatarBytes = 24 * 1024;

export async function prepareAvatar(file: File) {
  if (!inputTypes.includes(file.type) || file.size > 8 * 1024 * 1024) {
    throw new Error('authImageType');
  }

  const image = await createImageBitmap(file);
  try {
    const side = Math.min(image.width, image.height);
    const size = Math.min(512, side);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('authImagePrepareFailed');

    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'high';
    context.fillStyle = '#fff';
    context.fillRect(0, 0, size, size);
    context.drawImage(
      image,
      (image.width - side) / 2,
      (image.height - side) / 2,
      side,
      side,
      0,
      0,
      size,
      size,
    );

    const encode = (quality: number) => canvas.toDataURL('image/jpeg', quality);
    const fits = (data: string) => atob(data.split(',')[1]).length <= maxAvatarBytes;
    const highest = encode(0.92);
    if (fits(highest)) return highest;

    // Preserve 512px detail while honoring the existing API's 24 KiB limit.
    // Reject images that cannot fit at reasonable quality rather than silently blurring them.
    let low = 0.55;
    let high = 0.92;
    let best = encode(low);
    if (!fits(best)) throw new Error('authImageTooDetailed');
    for (let attempt = 0; attempt < 6; attempt++) {
      const quality = (low + high) / 2;
      const candidate = encode(quality);
      if (fits(candidate)) {
        best = candidate;
        low = quality;
      } else {
        high = quality;
      }
    }
    return best;
  } finally {
    image.close();
  }
}
