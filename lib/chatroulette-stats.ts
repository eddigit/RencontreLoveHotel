export type RouletteDay = {
  day: string
  searches: number
  proposals: number
  accepted: number
  video: number
  messages: number
  skips: number
  waitMs: number
}

export function rouletteTotals(days: RouletteDay[]) {
  const sums = days.reduce((out, day) => ({
    searches: out.searches + day.searches,
    proposals: out.proposals + day.proposals,
    accepted: out.accepted + day.accepted,
    video: out.video + day.video,
    messages: out.messages + day.messages,
    skips: out.skips + day.skips,
    waitMs: out.waitMs + day.waitMs
  }), {searches:0, proposals:0, accepted:0, video:0, messages:0, skips:0, waitMs:0})
  return {
    ...sums,
    acceptanceRate: sums.proposals ? sums.accepted / sums.proposals : null,
    // Both participants have a wait time. A new arrival can be matched immediately.
    averageWaitSeconds: sums.proposals ? sums.waitMs / (2 * sums.proposals * 1000) : null
  }
}
