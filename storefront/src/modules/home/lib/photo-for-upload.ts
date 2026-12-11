export type UploadPhoto = { dataUrl: string; mime: string; name: string }

/**
 * A photo as a data URL, shrunk first when it's big: 1600 px on the long side, as JPEG (five fit in one request).
 * For reference pictures sent inside a form (Vercel takes 4.5 MB a request), not print files.
 * Anything the browser can't decode (HEIC in Chrome) goes as it is.
 * Self-contained (no outside names) so e2e-studio/byo-photo.spec.ts can run it in a real browser.
 */
export async function photoForUpload(file: File, shrinkOverBytes = 500 * 1024, maxSidePx = 1600): Promise<UploadPhoto> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => (typeof r.result === "string" ? resolve(r.result) : reject(new Error("not a data URL")))
    r.onerror = () => reject(r.error ?? new Error("read failed"))
    r.readAsDataURL(file)
  })
  const original = { dataUrl, mime: file.type, name: file.name }
  if (file.size <= shrinkOverBytes || typeof createImageBitmap !== "function") return original
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" })
    const scale = Math.min(1, maxSidePx / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement("canvas")
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    const ctx = canvas.getContext("2d")
    if (!ctx) return original
    ctx.fillStyle = "#ffffff" // JPEG has no see-through parts
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    bitmap.close()
    const jpeg = canvas.toDataURL("image/jpeg", 0.85)
    if (jpeg.length >= dataUrl.length) return original
    return { dataUrl: jpeg, mime: "image/jpeg", name: file.name.replace(/\.[^.]*$/, "") + ".jpg" }
  } catch {
    return original
  }
}
