import { GroupedList } from "../../../frontend/foundation/grouped-list.tsx";
import { ListCell, ListIcon } from "../../../frontend/foundation/list-cell.tsx";
import type { WechatPageProps } from "./wechat-page.tsx";

/** 发现始终可达；刷新后来源无法识别时，保存空间只按稳定标识提供只读入口。 */
export function WechatDiscover({
  state,
  navigation,
}: Pick<WechatPageProps, "state" | "navigation">) {
  const scopeId = state.momentsScopeId;
  const savedScopes = Object.keys(state.data.moments ?? {});
  return scopeId ? (
    <GroupedList>
      <ListCell
        leading={
          <ListIcon
            tint="#28b96e"
            path="M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 1 1 19 0ZM8 3.5l5 6.5m7-3-8 2M21 15l-5-6m0 11-2-8M4 17l8-2M3 9l6 6"
          />
        }
        title="朋友圈"
        onClick={() => navigation.push({ page: "moments", scopeId })}
      />
    </GroupedList>
  ) : savedScopes.length ? (
    <GroupedList
      title="已保存的朋友圈"
      description="当前无法识别资料空间，可按稳定空间标识只读查看。"
    >
      {savedScopes.map((savedScope) => (
        <ListCell
          key={savedScope}
          title={savedScope}
          onClick={() => navigation.push({ page: "moments", scopeId: savedScope })}
        />
      ))}
    </GroupedList>
  ) : (
    <p className="wechat-notice">连接人物资料并选择帐号后，即可进入朋友圈。</p>
  );
}
