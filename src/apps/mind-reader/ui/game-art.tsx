import { useId } from "react";
import { ProfileAvatar } from "../../../frontend/images/profile-avatar.tsx";
import type { GamePerson } from "../game-records.ts";

export function GameAvatar({ person }: { person: GamePerson }) {
  return (
    <ProfileAvatar className="games-avatar" path={person.avatar?.imagePath}>
      {Array.from(person.name).slice(-1)}
    </ProfileAvatar>
  );
}

// 前后台及导航栈可同时挂载多个场景，各自引用独立的渐变和星纹。
function OracleColors({ id }: { id: string }) {
  return (
    <defs>
      <linearGradient id={id + "fur"} x1=".4" x2=".6" y2="1">
        <stop stopColor="#fffaff" />
        <stop offset=".54" stopColor="#ffefff" />
        <stop offset="1" stopColor="#bb9de7" />
      </linearGradient>
      <linearGradient id={id + "hood"} x2=".7" y2="1">
        <stop stopColor="#ad85ed" />
        <stop offset=".5" stopColor="#7153c5" />
        <stop offset="1" stopColor="#402466" />
      </linearGradient>
      <radialGradient id={id + "orb"} cx=".42" cy=".27" r=".74">
        <stop stopColor="white" />
        <stop offset=".28" stopColor="#a6f9ff" />
        <stop offset=".6" stopColor="#76a0fc" />
        <stop offset=".87" stopColor="#9252e6" />
        <stop offset="1" stopColor="#f790eb" />
      </radialGradient>
      <radialGradient id={id + "glow"}>
        <stop stopColor="#17ebff" stopOpacity=".8" />
        <stop offset="1" stopColor="#8d76ff" stopOpacity="0" />
      </radialGradient>
      <path id={id + "star"} d="M0-9Q1-1 7 0Q1 1 0 9Q-1 1-7 0Q-1-1 0-9" />
    </defs>
  );
}

export function Oracle({ thinking = false }: { thinking?: boolean }) {
  const id = useId();
  const paint = (key: string) => "url(#" + id + key + ")";
  return (
    <svg
      className="reader-oracle"
      data-thinking={thinking}
      viewBox="0 0 206 178"
      aria-hidden="true"
    >
      <OracleColors id={id} />
      <ellipse cx="109" cy="158" rx="81" ry="11" fill="#180940" opacity=".55" />
      <path
        d="M149 143Q205 121 184 96Q179 112 154 113Z"
        fill={paint("fur")}
        stroke="#e8d2ff"
        strokeWidth="2"
      />
      <path
        d="M38 149Q56 121 69 91H142Q150 130 177 144Q143 173 38 149"
        fill={paint("hood")}
        stroke="#f0bef9"
        strokeWidth="2"
      />
      <g className="reader-oracle-head">
        <path
          d="M58 51Q44 8 55 9Q69 10 88 29Q106 24 126 29Q158 5 163 10Q171 15 157 53C192 136 24 140 58 51"
          fill={paint("fur")}
          stroke="#fff6ff"
          strokeWidth="3"
        />
        <path d="M61 40 57 19Q70 23 77 32M139 32Q151 22 158 19L153 41" fill="#e59bc5" />
        <path
          d="M65 60Q77 48 100 55Q107 58 114 55Q143 48 151 64Q163 99 107 101Q53 100 65 60"
          fill="#3b265e"
        />
        <path d="M70 86Q105 100 145 86Q133 103 104 101Q77 100 70 86" fill="#563f85" />
        <g fill="#b7fff4" className="reader-eyes">
          <ellipse cx="86" cy="73" rx="5" ry="8" />
          <ellipse cx="129" cy="73" rx="5" ry="8" />
        </g>
        <path
          d="M101 81q3 5 6 0 3 5 6 0"
          fill="none"
          stroke="#fff7ff"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <path d="M74 82h6m54 0h6" stroke="#ff98cf" strokeWidth="4" strokeLinecap="round" />
        <path d="M57 46Q103 12 158 46" fill="none" stroke="#f7b749" strokeWidth="2" />
        <path
          d="m106 18 5 14 10 5-10 4-5 13-4-13-11-4 11-5Z"
          fill="#ffcd6c"
          stroke="#fff4a3"
          strokeWidth="2"
        />
        <path d="m106 29 4 8-4 7-4-7Z" fill="#c570b6" />
        <circle cx="157" cy="57" r="4" fill="#e7ae47" />
        <path d="M157 61v10" stroke="#ffc171" strokeWidth="2" />
        <use href={"#" + id + "star"} x="157" y="75" fill="#ffd987" />
      </g>
      <path
        d="M61 111Q96 142 151 111L154 128Q100 154 58 126Z"
        fill="#482d90"
        stroke="#fbc46c"
        strokeWidth="2"
      />
      <ellipse cx="104" cy="125" rx="74" ry="61" fill={paint("glow")} />
      <path d="M78 149h54l6 10q-33 10-66 0Z" fill="#f6b158" stroke="#fce5ad" strokeWidth="2" />
      <g className="reader-sphere">
        <circle cx="104" cy="125" r="32" fill={paint("orb")} stroke="#ccfbff" strokeWidth="2" />
        <path
          d="M81 115q4-10 16-14"
          fill="none"
          stroke="#fff"
          strokeWidth="4"
          strokeLinecap="round"
        />
        <path
          d="M73 122C18 140 130 163 155 133Q161 126 135 123"
          transform="rotate(-16 104 125)"
          stroke="#ffed9e"
          strokeWidth="1.6"
          fill="none"
        />
        <use href={"#" + id + "star"} x="107" y="124" fill="#fff" />
      </g>
      <g fill={paint("fur")} stroke="white" strokeWidth="1.4">
        <ellipse cx="67" cy="139" rx="13" ry="11" transform="rotate(30 67 139)" />
        <ellipse cx="144" cy="139" rx="13" ry="11" transform="rotate(-30 144 139)" />
      </g>
      <g fill="#ffdf8a">
        <use href={"#" + id + "star"} x="25" y="63" />
        <use href={"#" + id + "star"} x="176" y="36" />
        <use href={"#" + id + "star"} x="46" y="105" />
        <path d="M31 15Q17 36 45 36Q18 51 14 28Q14 17 31 15" />
      </g>
    </svg>
  );
}

export function Life({ used }: { used: boolean }) {
  return (
    <svg
      className="reader-life"
      data-used={used}
      width="19"
      height="19"
      viewBox="0 0 20 20"
      aria-hidden="true"
    >
      <path d="M10 18 Q1 11 1 6 A5 5 0 0 1 10 4 A5 5 0 0 1 19 6 Q19 11 10 18" />
    </svg>
  );
}

/** 封存答案的信封。闭合并压着蜡封，结局时翻开封口露出里面的纸条。 */
export function SealedLetter({
  opened = false,
  className,
}: {
  opened?: boolean;
  className?: string;
}) {
  return (
    <svg className={className} viewBox="0 0 64 54" aria-hidden="true">
      {opened ? (
        <>
          <rect
            x="12"
            y="3"
            width="40"
            height="36"
            rx="4"
            fill="#fffaf1"
            stroke="#d4ac6e"
            strokeWidth="1.4"
          />
          <path
            d="M18 12h28M18 18h24M18 24h26"
            fill="none"
            stroke="#c7a06d"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          <path
            d="M5 20 32 38l27-18v24a6 6 0 0 1-6 6H11a6 6 0 0 1-6-6Z"
            fill="#f6dfb5"
            stroke="#c49651"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <path
            d="M5 20 32 38l27-18"
            fill="none"
            stroke="#c49651"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
        </>
      ) : (
        <>
          <rect
            x="5"
            y="13"
            width="54"
            height="36"
            rx="6"
            fill="#f8e9c9"
            stroke="#c49651"
            strokeWidth="1.6"
          />
          <path
            d="M7 18Q32 38 57 18"
            fill="none"
            stroke="#c49651"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          <path
            d="M7 45 23 31M57 45 41 31"
            fill="none"
            stroke="#d9b681"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
          <circle cx="32" cy="31" r="9.5" fill="#c7476b" stroke="#9c2f4f" strokeWidth="1.6" />
          <circle
            cx="32"
            cy="31"
            r="6.4"
            fill="none"
            stroke="#ffd7c0"
            strokeOpacity=".6"
            strokeWidth="1"
          />
          <path
            d="m32 25.8 1.5 3.7 3.7 1.5-3.7 1.5-1.5 3.7-1.5-3.7-3.7-1.5 3.7-1.5Z"
            fill="#ffe9b8"
          />
        </>
      )}
    </svg>
  );
}
