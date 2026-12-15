import { Fragment, useState } from "react";
import { ProfileAvatar } from "../../../frontend/images/profile-avatar.tsx";
import { Button } from "../../../frontend/foundation/button.tsx";
import { GroupedList } from "../../../frontend/foundation/grouped-list.tsx";
import { ListCell } from "../../../frontend/foundation/list-cell.tsx";
import { NavBar, NavBarActionGroup } from "../../../frontend/foundation/nav-bar.tsx";
import { Page } from "../../../frontend/foundation/page.tsx";
import { displayFields, personLinks, tableTitle } from "../display-records.ts";
import type { BrowseRecord } from "../public.ts";
import type { DataPageProps, Route } from "./data-source-app.tsx";
import { CategoryTitle } from "./data-record-list.tsx";
import { DataNotices, RecordOrigin } from "./data-source-status.tsx";
import { useDataRead } from "./use-data-read.ts";

type DetailProps = DataPageProps & { route: Extract<Route, { page: "detail" }> };

export function RecordDetail(props: DetailProps) {
  const { state, navigation, route, source, tables } = props;
  const [copyResult, setCopyResult] = useState<string>();
  const detail = useDataRead(state, () =>
    source.browse({ ...state.context, id: route.id, table: route.table, limit: 1 }),
  );
  const selected = detail.value?.records[0];
  const { hostChatId } = state;
  const person = selected?.person;
  const title = tableTitle(tables, route.table);
  async function copyText(text: string) {
    setCopyResult(undefined);
    try {
      await navigator.clipboard.writeText(text);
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
          title={title + "详情"}
          back={{ label: route.back, onClick: navigation.pop }}
          right={
            <NavBarActionGroup label="资料操作">
              {person && hostChatId && (
                <Button
                  disabled={detail.stale}
                  onClick={() =>
                    navigation.push({ page: "edit", person, scope: state.context, hostChatId })
                  }
                >
                  编辑
                </Button>
              )}
              <Button disabled={!selected} onClick={() => void copyText(selected!.text)}>
                复制
              </Button>
            </NavBarActionGroup>
          }
        />
      }
    >
      <DataNotices state={state} status={detail} />
      {copyResult && (
        <p className="data-message" role="status">
          {copyResult}
        </p>
      )}
      {selected ? (
        <>
          <h2 className="data-title">
            {person && (
              <ProfileAvatar className="data-character-avatar" path={person.avatar?.imagePath}>
                {person.name.slice(0, 1)}
              </ProfileAvatar>
            )}
            {selected.title}
          </h2>
          <RecordFields {...props} record={selected} />
          {route.table === "characters" && <PersonLinks {...props} record={selected} />}
          <RecordOrigin state={state} id={selected.id} />
        </>
      ) : (
        detail.value && <p className="data-empty">该条资料已从当前数据源中移除。</p>
      )}
    </Page>
  );
}

function RecordFields({ record, navigation, tables }: DataPageProps & { record: BrowseRecord }) {
  const fields = displayFields(record);
  const back = tableTitle(tables, record.table);
  if (!fields.length) {
    return <p className="data-empty">暂无详细资料</p>;
  }
  return (
    <GroupedList>
      {fields.map(({ key, label, value, links, missingLinks }) =>
        links.length ? (
          <Fragment key={key}>
            {links.map((link, index) => (
              <ListCell
                key={index}
                title={
                  <span className="data-field">
                    <small>{label}</small>
                    {link.title}
                  </span>
                }
                onClick={() =>
                  navigation.push({ page: "detail", table: link.table, id: link.id, back })
                }
              />
            ))}
            {missingLinks ? (
              <ListCell
                title={
                  <span className="data-field">
                    <small>{label}</small>另有 {missingLinks} 条引用已失效
                  </span>
                }
              />
            ) : null}
          </Fragment>
        ) : (
          <ListCell
            key={key}
            title={
              <span className="data-field">
                <small>{label}</small>
                {value}
              </span>
            }
          />
        ),
      )}
    </GroupedList>
  );
}

function PersonLinks({ record, navigation, tables }: DataPageProps & { record: BrowseRecord }) {
  return (
    <GroupedList title="关联资料">
      {Array.from(personLinks, ([key, label]) => {
        const table = tables.find((table) => table.key === key);
        const title = <CategoryTitle name={key} label={label} />;
        if (!table) {
          return null;
        }
        return table.error ? (
          <ListCell key={key} title={title} subtitle={table.error} value="不可用" />
        ) : (
          <ListCell
            key={key}
            title={title}
            onClick={() =>
              navigation.push({
                page: "browse",
                table: key,
                characterId: record.id,
              })
            }
          />
        );
      })}
    </GroupedList>
  );
}
