import { renderQueueIsFull, withRenderSlot } from "../service"

it("says full once 40 renders are waiting behind the 2 running", async () => {
  let release!: () => void
  const gate = new Promise<void>((resolve) => (release = resolve))
  const jobs = Array.from({ length: 41 }, () => withRenderSlot(() => gate))
  expect(renderQueueIsFull()).toBe(false)
  jobs.push(withRenderSlot(() => gate))
  expect(renderQueueIsFull()).toBe(true)
  release()
  await Promise.all(jobs)
  expect(renderQueueIsFull()).toBe(false)
})
