import { mapsUrl, streetLine } from "../street-line"

describe("streetLine", () => {
  it("puts a bare unit number in front the Australian way", () => {
    expect(streetLine({ address_1: "12 Smith St", address_2: "3" })).toBe("3/12 Smith St")
    expect(streetLine({ address_1: "12 Smith St", address_2: " 3A " })).toBe("3A/12 Smith St")
  })

  it("puts a worded unit in front with a comma", () => {
    expect(streetLine({ address_1: "12 Smith St", address_2: "Unit 3" })).toBe("Unit 3, 12 Smith St")
    expect(streetLine({ address_1: "12 Smith St", address_2: "Level 2" })).toBe("Level 2, 12 Smith St")
  })

  it("never drops either half", () => {
    expect(streetLine({ address_1: "12 Smith St", address_2: null })).toBe("12 Smith St")
    expect(streetLine({ address_1: "", address_2: "Unit 3" })).toBe("Unit 3")
    expect(streetLine({})).toBe("")
  })
})

describe("mapsUrl", () => {
  it("searches the whole address, unit included", () => {
    const url = mapsUrl({ address_1: "12 Smith St", address_2: "3", city: "Fyshwick", province: "ACT", postal_code: "2609", country_code: "au" })
    expect(url).toBe(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent("3/12 Smith St, Fyshwick, ACT, 2609, AU")}`)
  })
})
