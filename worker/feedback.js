// Display only. Floors for 0 through 10 unique correct words, then the exclusive upper bound.
const floors = [1, 5, 11, 19, 30, 43, 57, 71, 83, 92, 98, 100]

export function challengePercent(result, draw = Math.random()) {
  const count = result.a.length + result.newly.length
  const low = floors[count]
  return low + Math.floor(draw * (floors[count + 1] - low))
}
