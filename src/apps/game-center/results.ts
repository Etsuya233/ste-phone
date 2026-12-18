import type { Contestant, MatchSummary } from "../game-sdk/public.ts";

export function playerStats(matches: readonly MatchSummary[]) {
  const completed = matches.filter((m) => m.result);
  const wins = completed.filter((m) => m.result === "win").length;
  const firstLoss = completed.findIndex((m) => m.result === "loss");
  return {
    played: completed.length,
    wins,
    rate: completed.length ? Math.round((100 * wins) / completed.length) + "%" : "—",
    streak: firstLoss < 0 ? wins : firstLoss,
  };
}

interface Standing {
  person: Contestant;
  played: number;
  wins: number;
}

// 按人物 ID 合并，互换身份时战绩仍属于本人。最新对局中的名称优先。
export function standings(matches: readonly MatchSummary[]) {
  const rows = new Map<string, Standing>();
  function count(person: Contestant, win: boolean) {
    const row = rows.get(person.id) ?? { person, played: 0, wins: 0 };
    row.played++;
    if (win) {
      row.wins++;
    }
    rows.set(person.id, row);
  }
  for (const match of matches) {
    if (!match.result) {
      continue;
    }
    count(match.player, match.result === "win");
    count(match.opponent, match.result === "loss");
  }
  return Array.from(rows.values())
    .map((row) => ({ ...row, rate: row.wins / row.played }))
    .sort(
      (a, b) =>
        b.rate - a.rate || b.wins - a.wins || a.person.name.localeCompare(b.person.name, "zh-CN"),
    );
}
