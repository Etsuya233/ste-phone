import { SourceInfo, RecordOrigin, DataNotices } from "./data-source-status.tsx";
import { ProfileAvatar } from "../../../frontend/images/profile-avatar.tsx";
import type { CharacterProfile, DataScope, DataSourceSnapshot } from "../public.ts";
import type { PhoneDataService } from "../data-service.ts";
import { CharacterEditor } from "./character-editor.tsx";
import { NavigationStack } from "../../../frontend/foundation/navigation-stack.tsx";
import type { Navigation } from "../../../frontend/foundation/navigation-stack.tsx";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Button } from "../../../frontend/foundation/button.tsx";
import { GroupedList } from "../../../frontend/foundation/grouped-list.tsx";
import { ListCell } from "../../../frontend/foundation/list-cell.tsx";
import { NavBar, NavBarActionGroup } from "../../../frontend/foundation/nav-bar.tsx";
import { Page } from "../../../frontend/foundation/page.tsx";
import { StorySummaryPage } from "./story-summary-page.tsx";
import { categoryNames, displayRecords, recordText, type Category } from "../display-records.ts";

import { CategoryTitle, RecordList, categories } from "./data-record-list.tsx";
type Route =
  | { page: "browse"; category?: Category }
  | { page: "detail"; category: Category; id: string; back: string }
  | { page: "summary" }
  | { page: "edit"; person: CharacterProfile; scope: DataScope; hostChatId: string };

export function DataSourceApp({
  source,
  onHome,
  active,
}: {
  source: PhoneDataService;
  onHome(): void;
  active: boolean;
}) {
  const state = useSyncExternalStore(source.subscribe, source.getSnapshot);
  useEffect(() => {
    if (state.context.available) {
      void source.readBackground(source.getSnapshot().context).catch(() => {});
    }
  }, [
    source,
    state.hostChatId,
    state.context.chatIdentity,
    state.context.scopeId,
    state.context.available,
    state.revision,
  ]);
  return (
    <NavigationStack<Route>
      key={JSON.stringify([state.hostChatId, state.context.chatIdentity, state.context.scopeId])}
      active={active}
      initialRoutes={[{ page: "browse" }]}
    >
      {(route, navigation) => {
        switch (route.page) {
          case "edit":
            return (
              <CharacterEditor
                person={route.person}
                active={navigation.current}
                onBack={navigation.pop}
                onSave={(changes) =>
                  source.saveCharacter(route.scope, route.hostChatId, route.person.id, changes)
                }
              />
            );
          case "summary":
            return <StorySummaryPage source={source} onBack={navigation.pop} />;
          case "detail":
            return <RecordDetail route={route} state={state} navigation={navigation} />;
          case "browse":
            return (
              <DataBrowser
                category={route.category}
                state={state}
                onHome={onHome}
                navigation={navigation}
                onRefresh={() =>
                  void source
                    .readBackground({ ...source.getSnapshot().context, force: true })
                    .catch(() => {})
                }
              />
            );
        }
      }}
    </NavigationStack>
  );
}

function DataBrowser({
  category,
  state,
  onHome,
  navigation,
  onRefresh,
}: {
  category?: Category;
  state: DataSourceSnapshot;
  onHome(): void;
  navigation: Navigation<Route>;
  onRefresh(): void;
}) {
  const [search, setSearch] = useState("");
  const query = search.trim().toLocaleLowerCase();
  const data = state.data?.backgroundError ? null : state.data;
  const title = category ? categoryNames[category] : "资料";
  return (
    <Page
      className="data-page"
      navBar={
        <NavBar
          title={title}
          back={
            category
              ? { label: "资料", onClick: navigation.pop }
              : { label: "主屏幕", onClick: onHome }
          }
          right={
            <Button
              disabled={!state.context.available || state.status === "loading"}
              onClick={onRefresh}
            >
              刷新
            </Button>
          }
        />
      }
    >
      <DataNotices state={state} />
      {data && (
        <div className="data-search">
          <svg aria-hidden="true" viewBox="0 0 24 24">
            <circle cx="10" cy="10" r="7" />
            <path d="m15 15 6 6" />
          </svg>
          <input
            type="search"
            aria-label={category ? "搜索" + title : "搜索全部资料"}
            placeholder={category ? "搜索名称或正文" : "搜索人物、纪要或物品"}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
      )}
      {data && (category || query) ? (
        <RecordList
          data={data}
          query={query}
          category={category}
          onSelect={(item) =>
            navigation.push({ page: "detail", category: item.category, id: item.id, back: title })
          }
        />
      ) : (
        !category && (
          <>
            {(state.context.available || data) && (
              <GroupedList>
                {data &&
                  categories.map((key) => (
                    <ListCell
                      key={key}
                      title={<CategoryTitle name={key} />}
                      value={String(data[key].length)}
                      onClick={() => navigation.push({ page: "browse", category: key })}
                    />
                  ))}
                {state.context.available && (
                  <ListCell
                    title={<CategoryTitle name="summary" />}
                    onClick={() => navigation.push({ page: "summary" })}
                  />
                )}
              </GroupedList>
            )}
            <SourceInfo state={state} />
          </>
        )
      )}
    </Page>
  );
}

function RecordDetail({
  route,
  state,
  navigation,
}: {
  route: Extract<Route, { page: "detail" }>;
  state: DataSourceSnapshot;
  navigation: Navigation<Route>;
}) {
  const [copyResult, setCopyResult] = useState<string | null>(null);
  const { data, hostChatId } = state;
  const selected =
    data && displayRecords(data, route.category).find((item) => item.id === route.id);
  const person = selected?.person;
  async function copyText() {
    setCopyResult(null);
    try {
      await navigator.clipboard.writeText(recordText(selected!));
      setCopyResult("已复制正文");
    } catch (error) {
      setCopyResult("复制失败：" + (error instanceof Error ? error.message : String(error)));
    }
  }
  return (
    <Page
      className="data-page"
      navBar={
        <NavBar
          title={categoryNames[route.category] + "详情"}
          back={{ label: route.back, onClick: navigation.pop }}
          right={
            <NavBarActionGroup label="资料操作">
              {person && hostChatId && (
                <Button
                  onClick={() =>
                    navigation.push({ page: "edit", person, scope: state.context, hostChatId })
                  }
                >
                  编辑
                </Button>
              )}
              <Button disabled={!selected} onClick={() => void copyText()}>
                复制
              </Button>
            </NavBarActionGroup>
          }
        />
      }
    >
      <DataNotices state={state} />
      {copyResult && (
        <p className="data-message" role="status">
          {copyResult}
        </p>
      )}
      {selected && data ? (
        <>
          <h2 className="data-title">
            {person && (
              <ProfileAvatar className="data-character-avatar" path={person.avatar?.imagePath}>
                {person.name.slice(0, 1)}
              </ProfileAvatar>
            )}
            {selected.title}
          </h2>
          {selected.fields.length ? (
            <GroupedList>
              {selected.fields.map(({ label, value }, index) => (
                <ListCell
                  key={index}
                  title={
                    <span className="data-field">
                      <small>{label}</small>
                      {value}
                    </span>
                  }
                />
              ))}
            </GroupedList>
          ) : (
            <p className="data-empty">暂无详细资料</p>
          )}
          <RecordOrigin data={data} id={selected.id} />
        </>
      ) : (
        <p className="data-empty">该条资料已从当前数据源中移除。</p>
      )}
    </Page>
  );
}
