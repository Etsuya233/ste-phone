const pinyin = new Intl.Collator("zh-Hans-CN-u-co-pinyin");
const initials = [..."ABCDEFGHJKLMNOPQRSTWXYZ"];

// ICU 的拼音索引分隔符排在每组汉字之前，I/U/V 不作为汉语拼音声母。
export function contactInitial(name: string): string {
  const first = Array.from(name.trimStart().normalize("NFKD"))[0];
  if (!first) {
    return "#";
  }
  if (/^[a-z]$/i.test(first)) {
    return first.toUpperCase();
  }
  if (!/\p{Script=Han}/u.test(first)) {
    return "#";
  }
  return initials.findLast((letter) => pinyin.compare(first, "\uFDD0" + letter) >= 0) ?? "#";
}

export function contactGroups<T extends { name: string }>(people: readonly T[], query: string) {
  const keyword = query.trim().toLocaleLowerCase();
  const rows = people
    .filter((person) => person.name.toLocaleLowerCase().includes(keyword))
    .map((person) => ({ person, letter: contactInitial(person.name) }))
    .sort((a, b) =>
      a.letter === b.letter
        ? pinyin.compare(a.person.name, b.person.name)
        : rank(a.letter) - rank(b.letter),
    );
  return Map.groupBy(rows, (row) => row.letter);
}

function rank(letter: string) {
  return letter === "#" ? 26 : letter.charCodeAt(0) - 65;
}
