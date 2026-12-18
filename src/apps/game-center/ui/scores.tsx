import { useId } from "react";
import type { Contestant, MatchSummary } from "../../game-sdk/public.ts";
import { ProfileAvatar } from "../../../frontend/images/profile-avatar.tsx";
import { playerStats, standings } from "../results.ts";

function Avatar({ person }: { person: Contestant }) {
  return (
    <ProfileAvatar className="gc-avatar" path={person.avatar?.imagePath}>
      {Array.from(person.name).at(-1)}
    </ProfileAvatar>
  );
}

function Trophy() {
  const gold = useId();
  const cup = useId();
  return (
    <svg className="gc-cup" viewBox="0 0 142 128" aria-hidden="true">
      <defs>
        <linearGradient id={gold} x1="0" x2="1" y1="0" y2=".3">
          <stop stopColor="#e47d30" />
          <stop offset=".24" stopColor="#fff3ac" />
          <stop offset=".62" stopColor="#ffb629" />
          <stop offset="1" stopColor="#ffe392" />
        </linearGradient>
        <linearGradient id={cup} x1=".3" x2=".7" y1="0" y2="1">
          <stop stopColor="#fff6b2" />
          <stop offset=".57" stopColor="#ffb523" />
          <stop offset="1" stopColor="#ea6723" />
        </linearGradient>
      </defs>
      <ellipse cx="75" cy="116" rx="40" ry="5" fill="#241373" opacity=".35" />
      <g transform="rotate(12 70 66)">
        <path
          d="M48 31H24q0 36 36 36m33-36h24q0 36-36 36"
          fill="none"
          stroke={"url(#" + gold + ")"}
          strokeWidth="7"
          strokeLinejoin="round"
        />
        <path d="M65 72h13l2 17 13 8H49l13-8Z" fill={"url(#" + gold + ")"} />
        <path d="M39 22h64c-1 38-14 59-32 59S40 60 39 22" fill={"url(#" + cup + ")"} />
        <path d="M46 29q1 30 15 43" stroke="#fff8c4" fill="none" strokeWidth="4" opacity=".67" />
        <rect x="35" y="18" width="72" height="9" rx="4" fill={"url(#" + gold + ")"} />
        <path
          d="m71 34 5 10 11 2-8 8 2 11-10-6-10 6 2-11-8-8 11-2Z"
          fill="#f2881f"
          stroke="#fff0a1"
          strokeWidth="2.2"
        />
        <path d="M49 97h44l5 14H44Z" fill="#44338d" stroke="#201572" strokeWidth="2" />
        <rect x="58" y="100" width="26" height="8" rx="2" fill={"url(#" + gold + ")"} />
      </g>
      <path
        fill="#feffde"
        d="M26 63q0 10 10 11-10 1-10 11-1-10-11-11 10-1 11-11M111 8q0 9 9 9-9 1-9 10-1-9-10-10 9 0 10-9"
      />
      <path d="m8 30 6 7m88 58 6 5M42 6l3 6" stroke="#70f9da" strokeWidth="4" />
    </svg>
  );
}

export function Scoreboard({ matches }: { matches: readonly MatchSummary[] }) {
  const { played, wins, rate, streak } = playerStats(matches);
  return (
    <section className="gc-score" aria-label="我的战绩">
      <Trophy />
      <div className="gc-rate">
        <span>我的胜率</span>
        <strong>{rate}</strong>
      </div>
      <div className="gc-totals">
        <span>
          <b>{played}</b> 场对局
        </span>
        <span>
          <b>{wins}</b> 场胜利
        </span>
        <span>
          <b>{streak}</b> 连胜
        </span>
      </div>
    </section>
  );
}

export function MatchList({
  matches,
  name,
  launch,
  recent = false,
  installed,
}: {
  matches: readonly MatchSummary[];
  name: string;
  launch: (match: MatchSummary) => void;
  recent?: boolean;
  installed: boolean;
}) {
  const completed = matches.filter((m) => m.result);
  const visible = recent ? completed.slice(0, 3) : completed;
  return (
    <>
      {!recent && (
        <h2>
          {name} · {completed.length} 场
        </h2>
      )}
      {visible.length ? (
        <div className="gc-list">
          {visible.map((match) => (
            <button type="button" key={match.id} onClick={() => launch(match)}>
              <Avatar person={match.opponent} />
              <span>
                <strong>
                  {match.player.name} 对 {match.opponent.name}
                </strong>
                <small>
                  {new Date(match.finishedAt ?? match.createdAt).toLocaleDateString("zh-CN", {
                    month: "numeric",
                    day: "numeric",
                  })}{" "}
                  · {match.detail}
                </small>
              </span>
              <b className={"gc-" + match.result}>{match.result === "win" ? "胜利" : "落败"}</b>
              <span aria-hidden="true">›</span>
            </button>
          ))}
        </div>
      ) : (
        <p className="gc-empty">完成第一场对局后，在这里回顾战绩。</p>
      )}
      {!installed && visible.length > 0 && <p>点选战绩会安装并打开{name}。</p>}
    </>
  );
}

export function Rankings({ matches, name }: { matches: readonly MatchSummary[]; name: string }) {
  const rows = standings(matches);
  return (
    <>
      <h2>{name} · 角色榜</h2>
      {rows.length ? (
        <>
          <div className="gc-list">
            {rows.map(({ person, played, wins, rate }, i) => (
              <div key={person.id}>
                <b className="gc-rank">{i + 1}</b>
                <Avatar person={person} />
                <span>
                  <strong>{person.name}</strong>
                  <small>
                    {wins} 胜 · {played - wins} 负
                  </small>
                </span>
                <b>{Math.round(rate * 100)}%</b>
              </div>
            ))}
          </div>
          <p>同一角色的双方战绩合并统计。按胜率排名，胜率相同则胜场多的在前。</p>
        </>
      ) : (
        <p className="gc-empty">完成一局，就能看到你和搭档的排名。</p>
      )}
    </>
  );
}
