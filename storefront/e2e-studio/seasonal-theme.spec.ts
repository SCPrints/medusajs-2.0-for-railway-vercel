import { expect, test, type Page } from "@playwright/test"

import { prepareContext } from "./helpers"

// Seasonal themes recolour the site. Two things went wrong at Christmas 2026 (and
// Halloween before it): the header's menu, search and category links turned the
// theme's dark red on the dark green bar, and the footer's theme switch sat
// under the fixed "Chat with us" button. `?theme=` previews a theme any time of year.

test.beforeEach(async ({ context }) => {
  await prepareContext(context)
})

/** Contrast of every visible brand-coloured header control against the header bar. */
function headerContrasts(page: Page) {
  return page.evaluate(() => {
    const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!
    const rgb = (css: string) => {
      ctx.clearRect(0, 0, 1, 1)
      ctx.fillStyle = "#000"
      ctx.fillStyle = css
      ctx.fillRect(0, 0, 1, 1)
      return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3)
    }
    const lum = (c: number[]) =>
      c
        .map((v) => (v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
        .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0)
    const ratio = (a: number[], b: number[]) => {
      const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x)
      return Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100
    }
    const bar = rgb(getComputedStyle(document.querySelector(".theme-header-bar")!).backgroundColor)
    return [...document.querySelectorAll<HTMLElement>('[data-theme-region="header"] .text-brand')]
      .filter((el) => el.offsetParent && el.getBoundingClientRect().width > 0 && !el.matches(":hover"))
      .map((el) => ({
        control: (el.getAttribute("aria-label") || el.textContent || "").trim().slice(0, 30),
        ratio: ratio(rgb(getComputedStyle(el).color), bar),
      }))
  })
}

for (const theme of ["christmas", "halloween"]) {
  test(`${theme}: header links and icons are readable`, async ({ page }) => {
    await page.goto(`/au?theme=${theme}`)
    await expect(page.locator(`html[data-theme="${theme}"]`)).toHaveCount(1)
    const controls = await headerContrasts(page)
    expect(controls.length).toBeGreaterThan(3) // search, category links…
    // WCAG AA for text (the category links); the icons need only 3:1.
    expect(controls.filter((c) => c.ratio < 4.5)).toEqual([])
    // Phones: the menu (hamburger) icon.
    await page.setViewportSize({ width: 390, height: 844 })
    await expect(page.getByTestId("mobile-nav-menu-button")).toBeVisible()
    const phone = await headerContrasts(page)
    expect(phone.map((c) => c.control)).toContain("Open navigation menu")
    expect(phone.filter((c) => c.ratio < 4.5)).toEqual([])
  })

  test(`${theme}: the chat button doesn't cover the theme switch`, async ({ page }) => {
    await page.goto(`/au?theme=${theme}`)
    const toggle = page.getByTestId("theme-toggle")
    const chat = page.getByRole("button", { name: "Open chat" })
    await toggle.scrollIntoViewIfNeeded()
    await page.mouse.wheel(0, 10_000) // the bottom of the page, where the switch is last
    await expect(chat).toBeVisible()
    const [a, b] = [await toggle.boundingBox(), await chat.boundingBox()]
    const overlaps = !!a && !!b && a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
    expect(overlaps, `switch ${JSON.stringify(a)} vs chat ${JSON.stringify(b)}`).toBe(false)
    // And a real click reaches the switch: the look changes. Not necessarily to
    // classic: the switch belongs to the season by date, so a Halloween preview
    // in December shows "Christmas look" and clicking it turns Christmas on.
    await toggle.click()
    await expect(page.locator(`html[data-theme='${theme}']`)).toHaveCount(0)
  })
}
