import { storedMimeType } from "../stored-mime"

const b64 = (text: string) => Buffer.from(text).toString("base64")

describe("storedMimeType", () => {
  it("goes by the file name, not the content", () => {
    expect(storedMimeType("logo.PNG", b64("<html>"))).toBe("image/png")
    expect(storedMimeType("page.html", b64("<html>"))).toBe("application/octet-stream")
    expect(storedMimeType("art.ai", b64("x"))).toBe("application/octet-stream")
  })

  it("serves a plain SVG as an image and a scripted one as a download", () => {
    expect(storedMimeType("a.svg", b64('<svg><path d="M0 0"/></svg>'))).toBe("image/svg+xml")
    for (const bad of ["<svg><script>x</script></svg>", "<svg:script/>", '<svg onload="x()">', '<a href="javascript:x">']) {
      expect(storedMimeType("a.svg", b64(bad))).toBe("application/octet-stream")
      expect(storedMimeType("a.svg", Buffer.from(bad))).toBe("application/octet-stream")
    }
  })
})
