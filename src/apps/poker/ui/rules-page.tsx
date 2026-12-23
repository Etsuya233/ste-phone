import {
  GroupedList,
  AppPage,
  SegmentedControl,
  Switch,
} from "../../../frontend/foundation/foundation.tsx";
import type { Rules } from "../domain.ts";
import { defaultRules } from "../rules/index.ts";

export function RulesPage({
  rules,
  onChange,
  onBack,
}: {
  rules: Rules;
  onChange: (rules: Rules) => void;
  onBack: () => void;
}) {
  function option(key: keyof Rules, label: string, disabled = false) {
    return (
      <Switch
        label={label}
        checked={rules[key]}
        disabled={disabled}
        onCheckedChange={(value) => onChange({ ...rules, [key]: value })}
      />
    );
  }
  return (
    <AppPage
      lightStatusBar
      className="poker-rules-page"
      title="房规"
      back={{ label: "大厅", onClick: onBack }}
      actions={{
        label: "房规操作",
        items: [{ label: "复原", icon: "refresh", onClick: () => onChange(defaultRules) }],
      }}
    >
      <div className="poker-room-rules">
        <SegmentedControl
          label="出牌方向"
          value={rules.clockwise ? "cw" : "ccw"}
          options={[
            { value: "cw", label: "顺时针出牌" },
            { value: "ccw", label: "逆时针出牌" },
          ]}
          onValueChange={(value) => onChange({ ...rules, clockwise: value === "cw" })}
        />
        <GroupedList
          title="发牌与过牌"
          description="持有 ♦4 的人先出。首手和清台后不能过牌。关闭同轮再出后，过牌者要等到清台才能再出。"
        >
          {option("requireDiamondFour", "首手必须包含实体 ♦4")}
          {option("reentry", "过牌后同轮可再出")}
        </GroupedList>
        <GroupedList
          title="大小王"
          description={
            rules.jokers
              ? "双王单独打出为王炸。若关闭「王炸能压同花顺」，同花顺便能压王炸。"
              : "默认一副 52 张。加入大小王后使用 54 张。"
          }
        >
          {option("jokers", "加入大小王")}
          {option("wild", "王可作万能牌", !rules.jokers)}
          {option("rocketBeatsStraightFlush", "王炸能压同花顺", !rules.jokers)}
        </GroupedList>
        <GroupedList
          title="牌型大小"
          description="五张牌中，三带二压同花和顺子，同花压顺子。四张同点的炸弹能压这三种牌型，同花顺能压炸弹。"
        >
          {option("bombBeatsSmall", "炸弹可压单张、对子、三张")}
          {option("straightFlushBeatsSmall", "同花顺可压单张、对子、三张")}
          {option("flushSuitFirst", "同花先比花色")}
        </GroupedList>
        <RulesHelp rules={rules} />
      </div>
    </AppPage>
  );
}

export function RulesHelp({ rules }: { rules: Rules }) {
  const crossTypes = [
    rules.bombBeatsSmall && "炸弹",
    rules.straightFlushBeatsSmall && "同花顺",
    rules.jokers && "王炸",
  ]
    .filter(Boolean)
    .join("、");
  return (
    <div className="poker-guide">
      <h3>粤西锄大地</h3>
      <p>
        {rules.clockwise ? "顺时针" : "逆时针"}依次出牌，谁先出完谁赢。持有 ♦4 的人先出
        {rules.requireDiamondFour ? "，首手须带实体 ♦4" : ""}
        。其余人都过牌后清台，由最后出牌的人自由出牌。
        {rules.reentry ? "有人压牌后，过牌者也能再跟。" : "过牌后只能等清台再出。"}
      </p>
      <h4>从小到大</h4>
      <p>
        点数 4 5 6 7 8 9 10 J Q K A 2 3{rules.jokers ? " 小王 大王" : ""}
        <br />
        花色 ♦ ♣ ♥ ♠
      </p>
      <p>
        单张、对子先比点数，再比最大花色。三张和炸弹只比点数，三带二比三张的点数。顺子必须是五张连续牌，最大为
        QKA23，先比最高点数，再比该张花色。同花
        {rules.flushSuitFirst ? "先比花色，再逐张比点数。" : "从大到小逐张比点数，再比花色。"}
      </p>
      <p>
        顺子 ＜ 同花 ＜ 三带二 ＜ 炸弹
        {rules.jokers && !rules.rocketBeatsStraightFlush ? " ＜ 王炸" : ""} ＜ 同花顺
        {rules.jokers && rules.rocketBeatsStraightFlush ? " ＜ 王炸" : ""}
        。炸弹是四张同点牌，单独打出。
      </p>
      <p>
        单张、对子、三张须同型跟牌。
        {crossTypes && `${crossTypes}也可压这三类牌。`}
      </p>
      {rules.jokers && (
        <p>
          双王单独打出为王炸。
          {rules.wild
            ? "王与普通牌组合时，声明它所代表的牌面。替代后本手不能出现重复牌面。"
            : "大小王只能单出或组成王炸。"}
        </p>
      )}
    </div>
  );
}
