/**
 * The Content-Type a shopper's file is stored (and later served) as. It comes
 * from the file name, never from what the sender claims: a ".png" sent as
 * text/html was served as a web page. An SVG that can run script is stored as a
 * plain download.
 */
const MIME_BY_EXT: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  tif: "image/tiff",
  tiff: "image/tiff",
  svg: "image/svg+xml",
  pdf: "application/pdf",
}

// shortcut: a text scan, not an SVG sanitiser; enough while files are served
// from the separate r2.dev address, not from scprints.com.au.
const SCRIPT_IN_SVG = /<(\w+:)?script|\son[a-z]+\s*=|javascript:/i

export function storedMimeType(fileName: string, content: Buffer | string): string {
  const mime = MIME_BY_EXT[fileName.split(".").pop()?.toLowerCase() ?? ""] ?? "application/octet-stream"
  if (mime !== "image/svg+xml") return mime
  const text = (typeof content === "string" ? Buffer.from(content, "base64") : content).toString("utf8")
  return SCRIPT_IN_SVG.test(text) ? "application/octet-stream" : mime
}
