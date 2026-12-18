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

export function Crystal() {
  const id = useId();
  return (
    <svg className="games-crystal" viewBox="0 0 180 154" aria-hidden="true">
      <defs>
        <radialGradient id={id + "glass"} cx=".38" cy=".25" r=".75">
          <stop stopColor="#f3ffff" />
          <stop offset=".27" stopColor="#9dfff1" />
          <stop offset=".56" stopColor="#728aea" />
          <stop offset=".81" stopColor="#6250ca" />
          <stop offset=".93" stopColor="#9779ff" />
          <stop offset="1" stopColor="#a6e9ff" />
        </radialGradient>
        <linearGradient id={id + "metal"}>
          <stop stopColor="#e49a78" />
          <stop offset=".25" stopColor="#fff6b7" />
          <stop offset=".7" stopColor="#f0b87b" />
          <stop offset="1" stopColor="#b6578d" />
        </linearGradient>
        <path id={id + "star"} d="M0 -9 Q1 -1 7 0 Q1 1 0 9 Q-1 1 -7 0 Q-1 -1 0 -9" />
      </defs>
      <ellipse cx="90" cy="136" rx="50" ry="7" fill="#0f1039" opacity=".6" />
      <g fill={"url(#" + id + "metal)"}>
        <path d="M62 113 H118 Q118 127 129 130 V135 Q90 144 51 135 V130 Q62 127 62 113" />
        <ellipse cx="90" cy="130" rx="38" ry="6" fill="#443582" />
        <ellipse cx="90" cy="115" rx="35" ry="9" />
      </g>
      <circle
        cx="90"
        cy="68"
        r="48"
        fill={"url(#" + id + "glass)"}
        stroke="#bfeeff"
        strokeWidth="2"
      />
      <path
        d="M52 62 Q56 38 82 30"
        fill="none"
        stroke="white"
        strokeWidth="6"
        strokeLinecap="round"
        opacity=".75"
      />
      <ellipse cx="67" cy="72" rx="5" ry="7" fill="#212457" />
      <ellipse cx="105" cy="72" rx="5" ry="7" fill="#212457" />
      <path
        d="M81 79 Q86 85 91 79"
        fill="none"
        stroke="#212457"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <path d="M59 82h6m43 0h6" stroke="#ffa3c6" strokeWidth="5" strokeLinecap="round" />
      <path
        d="M45 53 C-44 60 64 119 141 102 C186 92 154 78 139 75"
        stroke="#a9fff3"
        strokeWidth="2"
        fill="none"
        transform="rotate(-18 90 70)"
      />
      <g fill="#fff7c7">
        <use href={"#" + id + "star"} x="21" y="48" />
        <use href={"#" + id + "star"} x="151" y="109" />
        <use href={"#" + id + "star"} x="130" y="29" transform="translate(-65 -14) scale(1.5)" />
        <circle cx="39" cy="111" r="4" />
        <circle cx="157" cy="56" r="2" />
      </g>
    </svg>
  );
}

export function Life({ used }: { used: boolean }) {
  return (
    <svg width="17" height="17" viewBox="0 0 20 20" aria-hidden="true">
      <path
        fill={used ? "#ffffff38" : "#ff9aaa"}
        d="M10 18 Q1 11 1 6 A5 5 0 0 1 10 4 A5 5 0 0 1 19 6 Q19 11 10 18"
      />
    </svg>
  );
}
