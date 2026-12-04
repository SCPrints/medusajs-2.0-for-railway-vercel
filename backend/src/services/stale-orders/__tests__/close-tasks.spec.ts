import { staleTasksToClose } from "../notify"

describe("staleTasksToClose", () => {
  it("closes tasks whose order is no longer stuck, keeps the rest", () => {
    const tasks = [
      { id: "t124", order_id: "order_124" }, // delivered, not stuck
      { id: "t137", order_id: "order_137" }, // still in quality check
      { id: "tNone", order_id: null },
    ]
    expect(staleTasksToClose(tasks, new Set(["order_137"]))).toEqual(["t124"])
  })
})
