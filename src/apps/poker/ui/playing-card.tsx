import { ProfileAvatar } from "../../../frontend/images/profile-avatar.tsx";
import type { Card, Person, Play } from "../domain.ts";

export function SeatAvatar({
  person,
  seat,
  badge,
}: {
  person: Person;
  seat: number;
  badge?: boolean;
}) {
  const avatar = (
    <ProfileAvatar className={`poker-avatar poker-avatar-${seat}`} path={person.avatar?.imagePath}>
      {Array.from(person.name).at(-1)}
    </ProfileAvatar>
  );
  if (!badge) {
    return avatar;
  }
  return (
    <span className="poker-avatar-wrap">
      {avatar}
      <span className="poker-seat-badge" aria-hidden="true">
        {seat + 1}
      </span>
    </span>
  );
}

const symbols: Record<string, string> = {
  "♦": "M12 0Q16 7 22 12Q16 17 12 24Q8 17 2 12Q8 7 12 0",
  "♥": "M12 23C10 19 0 13 0 7C0 0 9-2 12 5C15-2 24 0 24 7C24 13 14 19 12 23",
  "♣": "M10.7 15.4C7 24 -3 18 1 11.8Q3 8.7 7.6 10C2 2 14-4 17 4Q18 7 16.4 10Q21 8.7 23 11.8C27 18 17 24 13.3 15.4Q13.3 20 17 23H7Q10.7 20 13.3 15.4",
  "♠": "M12 0C8 5 0 9 0 14C0 20 7 22 11 16Q11 20 7 23H17Q13 20 13 16C17 22 24 20 24 14C24 9 16 5 12 0",
};

export function PlayingCard({ card, as }: { card: Card; as?: Card }) {
  const face = as ?? card;
  const suit = face[0]!;
  const pip = symbols[suit];
  const rank = face.slice(1);
  return (
    <span
      className="poker-card"
      data-red={["♦", "♥", "大"].includes(suit)}
      aria-label={as ? `${card}作${as}` : card}
      role="img"
    >
      <svg viewBox="0 0 80 112" aria-hidden="true" fill="currentColor">
        {pip ? (
          <>
            <text
              x="15"
              y="29"
              textAnchor="middle"
              fontSize={rank === "10" ? 25 : 31}
              letterSpacing={rank === "10" ? -2 : 0}
            >
              {rank}
            </text>
            <path d={pip} transform="translate(4 33) scale(.9)" />
            <path d={pip} transform="translate(25 49) scale(1.54)" />
            <path d={pip} transform="translate(76 108) rotate(180) scale(.65)" />
          </>
        ) : (
          <>
            <text x="15" y="25" textAnchor="middle" fontSize="23">
              {suit}
              <tspan x="15" dy="25">
                王
              </tspan>
            </text>
            <path d="M24 55l13 9 9-20 10 20 13-9-4 22H28zm5 25h35v4H29z" />
            <circle cx="23" cy="52" r="3" />
            <circle cx="46" cy="40" r="3" />
            <circle cx="70" cy="52" r="3" />
          </>
        )}
        {as && (
          <g className="poker-original">
            <rect x="2" y="58" width="28" height="52" rx="5" fill="var(--poker-gold)" />
            <text x="16" y="80" fontSize="23" textAnchor="middle" fill="var(--poker-night)">
              {card[0]}
              <tspan x="16" dy="24">
                王
              </tspan>
            </text>
          </g>
        )}
      </svg>
    </span>
  );
}

export function formatPlay({ cards, wildcards }: Pick<Play, "cards" | "wildcards">) {
  return cards.map((card) => (wildcards?.[card] ? `${card}→${wildcards[card]}` : card)).join(" ");
}

export function PlayedHand({ play }: { play: Play }) {
  return (
    <span className="poker-played" title={formatPlay(play)}>
      {play.cards.map((card) => (
        <PlayingCard key={card} card={card} as={play.wildcards?.[card]} />
      ))}
    </span>
  );
}

/** 侧栏牌谱专用的紧凑象牙牌贴，避免大 SVG 挤压截断。 */
export function CardChips({ play }: { play: Pick<Play, "cards" | "wildcards"> }) {
  return (
    <span className="poker-chips" aria-label={formatPlay(play)}>
      {play.cards.map((card) => {
        const as = play.wildcards?.[card];
        const face = as ?? card;
        const suit = face[0]!;
        const red = ["♦", "♥", "大"].includes(suit);
        return (
          <span key={card} className="poker-chip" data-red={red} data-wild={!!as}>
            {face}
            {as && <sub>{card[0]}</sub>}
          </span>
        );
      })}
    </span>
  );
}

/** 角色框右侧专用的迷你叠牌扇面：点数与花色竖排在左缘，5 张叠放依然一目了然。 */
export function MiniCardFan({
  play,
  lead,
  passed,
  stale,
}: {
  play: Play;
  lead?: boolean;
  passed?: boolean;
  stale?: boolean;
}) {
  return (
    <span
      className="poker-mfan"
      data-lead={!!lead}
      data-passed={!!passed}
      data-stale={!!stale}
      aria-label={`${play.handType} ${formatPlay(play)}`}
    >
      <span className="poker-mcards" data-count={play.cards.length}>
        {play.cards.map((card) => {
          const as = play.wildcards?.[card];
          const face = as ?? card;
          const suit = face[0]!;
          const isJoker = suit === "大" || suit === "小";
          const rank = isJoker ? suit : face.slice(1);
          const pip = isJoker ? "王" : suit;
          const red = suit === "♦" || suit === "♥" || suit === "大";
          return (
            <span key={card} className="poker-mcard" data-red={red} data-wild={!!as}>
              <span className="poker-mcard-idx" data-wide={rank === "10"}>
                <b>{rank}</b>
                <i>{pip}</i>
              </span>
              <span className="poker-mcard-pip" aria-hidden="true">
                {pip}
              </span>
            </span>
          );
        })}
        {passed && <em className="poker-mcard-pass">过</em>}
      </span>
      <span className="poker-mcard-type">{stale ? `上轮·${play.handType}` : play.handType}</span>
    </span>
  );
}
