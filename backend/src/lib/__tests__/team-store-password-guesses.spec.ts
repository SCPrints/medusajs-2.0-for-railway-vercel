import { PASSWORD_GUESS_LIMIT, checkStorePassword } from "../../services/team-store/password-guesses"
import { hashStorePassword } from "../../services/team-store/sign"

const store = { id: "tstore_guess", password_hash: hashStorePassword("wings2027") }
// REVALIDATE_SECRET is unset in tests, so the relay's forwarded IP is trusted.
const from = (ip: string) => ({ headers: { "x-scp-client-ip": ip } })

describe("team store password guesses", () => {
  it("locks one visitor after 10 wrong passwords, even for the right one, for 15 minutes", () => {
    const t = 1_000_000
    for (let i = 0; i < PASSWORD_GUESS_LIMIT; i++) expect(checkStorePassword(store, `nope${i}`, from("1.1.1.1"), t)).toBe("wrong")
    expect(checkStorePassword(store, "wings2027", from("1.1.1.1"), t + 1000)).toBe("locked")
    expect(checkStorePassword(store, "wings2027", from("2.2.2.2"), t + 1000)).toBe("ok") // other buyers unaffected
    expect(checkStorePassword({ ...store, id: "tstore_other" }, "wings2027", from("1.1.1.1"), t)).toBe("ok") // other stores too
    expect(checkStorePassword(store, "wings2027", from("1.1.1.1"), t + 15 * 60_000)).toBe("ok")
  })

  it("a right password clears earlier misses; no password or no store password isn't a guess", () => {
    const t = 5_000_000
    for (let i = 0; i < PASSWORD_GUESS_LIMIT - 1; i++) checkStorePassword(store, "nope", from("3.3.3.3"), t)
    expect(checkStorePassword(store, "wings2027", from("3.3.3.3"), t)).toBe("ok")
    for (let i = 0; i < PASSWORD_GUESS_LIMIT - 1; i++) expect(checkStorePassword(store, "nope", from("3.3.3.3"), t)).toBe("wrong")
    expect(checkStorePassword(store, undefined, from("4.4.4.4"), t)).toBe("missing")
    expect(checkStorePassword({ id: "open", password_hash: null }, "anything", from("4.4.4.4"), t)).toBe("ok")
  })

  it.each([
    ["Fly", "sc-prints-backend", "fly-client-ip", "do-connecting-ip"],
    ["DigitalOcean", undefined, "do-connecting-ip", "fly-client-ip"],
  ])("on %s, only the host's own header picks the visitor, not one the caller wrote", (host, flyApp, hostHeader, otherHeader) => {
    const prev = { ...process.env }
    process.env.REVALIDATE_SECRET = "relay-secret"
    if (flyApp) process.env.FLY_APP_NAME = flyApp
    else delete process.env.FLY_APP_NAME
    try {
      const t = 9_000_000
      const s = { ...store, id: `tstore_${host}` }
      const direct = (spoof: string, ip = "6.6.6.6") => ({
        headers: { "x-forwarded-for": spoof, "x-scp-client-ip": spoof, [otherHeader]: spoof, [hostHeader]: ip },
      })
      for (let i = 0; i < PASSWORD_GUESS_LIMIT; i++) checkStorePassword(s, "nope", direct(`9.9.9.${i}`), t)
      expect(checkStorePassword(s, "wings2027", direct("9.9.9.99"), t)).toBe("locked")
      expect(checkStorePassword(s, "wings2027", direct("9.9.9.99", "7.7.7.7"), t)).toBe("ok") // other buyers unaffected
    } finally {
      process.env = prev
    }
  })
})
