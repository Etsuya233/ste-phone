import {
  Checkbox,
  TextField,
  RadioCell,
  GroupedList,
  ListCell,
} from "../../../frontend/foundation/foundation.tsx";
import { TextAreaField } from "../../../frontend/foundation/text-area-field.tsx";
import { useEffect, useState } from "react";
import { AppPage } from "../../../frontend/foundation/app-page.tsx";
import { WechatChatTimeline, type WechatChatProps } from "./wechat-chat.tsx";
import { PersonAvatar, type WechatPageProps } from "./wechat-page.tsx";
import { wechatChatWriteBusy } from "./wechat-chat-writing.ts";
import type { WechatGroupConversation } from "../wechat.ts";

export function WechatGroupChat(props: WechatChatProps) {
  const { wechat, id, state, navigation } = props;
  const group = wechat.getConversation(id);
  return group?.kind === "group" ? (
    <WechatChatTimeline
      {...props}
      conversation={group}
      name={group.name}
      currentId={group.id}
      canSend={state.scopeId === group.people[0].scopeId}
    />
  ) : (
    <AppPage title="群聊" back={{ label: "微信", onClick: navigation.pop }}>
      <p className="wechat-notice">当前帐号无法访问此群聊。</p>
    </AppPage>
  );
}

export function WechatGroupDetailsPage(props: WechatPageProps & { id?: string; active: boolean }) {
  const { state, id, wechat, navigation } = props;
  const group = id === undefined ? undefined : wechat.getConversation(id);
  const account = state.data.account;
  if (!account || (id !== undefined && group?.kind !== "group")) {
    return (
      <AppPage title="群资料" back={{ label: "返回", onClick: navigation.pop }}>
        <p className="wechat-notice">当前帐号无法访问此群聊。</p>
      </AppPage>
    );
  }
  return (
    <GroupDetailsForm
      {...props}
      accountId={account.id}
      group={group?.kind === "group" ? group : undefined}
    />
  );
}

function GroupDetailsForm({
  wechat,
  state,
  navigation,
  group,
  accountId,
  active,
}: WechatPageProps & {
  active: boolean;
  group?: WechatGroupConversation;
  accountId: string;
}) {
  const [name, setName] = useState(group?.name ?? "");
  const [description, setDescription] = useState(group?.description ?? "");
  const [members, setMembers] = useState(group?.memberIds ?? [accountId]);
  const [error, setError] = useState("");
  const [submission, setSubmission] = useState<"idle" | "saving" | "saved">("idle");
  const busy =
    submission !== "idle" || wechatChatWriteBusy(state) || state.loading || !!state.error;
  const available = new Set(state.people.map(({ id }) => id));
  const candidates = [
    ...state.people,
    ...(group?.people.filter(({ id }) => group.memberIds.includes(id) && !available.has(id)) ?? []),
  ];
  useEffect(() => {
    if (active && submission === "saved") {
      navigation.pop();
    }
  }, [active, navigation, submission]);
  async function save() {
    setError("");
    setSubmission("saving");
    try {
      await wechat.saveGroup({ name, description, memberIds: members }, group?.id);
      setSubmission("saved");
    } catch (failure) {
      setSubmission("idle");
      setError((failure as Error).message);
    }
  }
  return (
    <AppPage
      title={group ? "群资料" : "发起群聊"}
      back={{ label: "返回", onClick: navigation.pop, disabled: submission !== "idle" }}
      actions={{
        label: "群聊操作",
        items: [
          {
            label: group ? "保存" : "创建",
            icon: group ? "save" : "add",
            disabled: busy || !name.trim() || (!group && members.length < 2),
            onClick: () => void save(),
          },
        ],
      }}
    >
      <GroupedList>
        <TextField
          label="群名"
          value={name}
          onChange={(event) => setName(event.target.value)}
          disabled={busy}
        />
        <TextAreaField
          label="群说明"
          rows={3}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          disabled={busy}
        />
      </GroupedList>
      <GroupedList title={`群成员（${members.length}）`}>
        {candidates.map((person) => (
          <GroupPersonOption
            key={person.id}
            person={person}
            checked={members.includes(person.id)}
            disabled={busy || person.id === accountId}
            self={person.id === accountId}
            onChange={(checked) =>
              setMembers((current) =>
                checked ? [...current, person.id] : current.filter((id) => id !== person.id),
              )
            }
          />
        ))}
      </GroupedList>
      {error && (
        <p className="wechat-notice" role="alert">
          {error}
        </p>
      )}
    </AppPage>
  );
}

export function WechatGroupRound({
  wechat,
  state,
  id,
  navigation,
  active,
}: WechatPageProps & { id: string; active: boolean }) {
  const group = wechat.getConversation(id);
  const accountId = state.data.account?.id;
  const [specified, setSpecified] = useState(false);
  const [members, setMembers] = useState<string[]>([]);
  const [guidance, setGuidance] = useState("");
  const [error, setError] = useState("");
  const [submission, setSubmission] = useState<"idle" | "sending" | "sent">("idle");
  const candidates =
    group?.kind === "group"
      ? state.people.filter(
          (person) => person.id !== accountId && group.memberIds.includes(person.id),
        )
      : [];
  const busy =
    submission !== "idle" || wechatChatWriteBusy(state) || state.loading || !!state.error;
  useEffect(() => {
    if (active && submission === "sent") {
      navigation.pop();
    }
  }, [active, navigation, submission]);
  function send() {
    setError("");
    const text = wechat.getDraft(id);
    setSubmission(text.trim() ? "sending" : "sent");
    void wechat
      .send(id, text, {
        onSent: () => setSubmission("sent"),
        round: { memberIds: specified ? members : undefined, guidance },
      })
      .then(
        (saved) => {
          const reply = wechat.getSnapshot().reply;
          if (!saved && reply.status === "error") {
            setSubmission("idle");
            setError(reply.error);
          }
        },
        (failure: Error) => {
          setSubmission("idle");
          setError(failure.message);
        },
      );
  }
  return (
    <AppPage
      title="本轮发言设置"
      back={{ label: "返回", onClick: navigation.pop, disabled: submission !== "idle" }}
      actions={{
        label: "发言操作",
        items: [
          {
            label: "发送",
            icon: "send",
            disabled: busy || !candidates.length || (specified && !members.length),
            onClick: send,
          },
        ],
      }}
    >
      <GroupedList title="发言方式">
        <RadioCell
          name={id}
          title="自动参与"
          checked={!specified}
          disabled={busy}
          onSelect={() => setSpecified(false)}
        />
        <RadioCell
          name={id}
          title="指定人物"
          checked={specified}
          disabled={busy}
          onSelect={() => setSpecified(true)}
        />
      </GroupedList>
      {specified && (
        <GroupedList title="发言人物">
          {candidates.map((person) => (
            <GroupPersonOption
              key={person.id}
              person={person}
              disabled={busy}
              checked={members.includes(person.id)}
              onChange={(checked) =>
                setMembers((current) =>
                  checked
                    ? [...current, person.id]
                    : current.filter((member) => member !== person.id),
                )
              }
            />
          ))}
        </GroupedList>
      )}
      <GroupedList description="发送会提交当前草稿与队列，并按本页设置生成回复。">
        <TextAreaField
          label="本轮指引"
          rows={3}
          value={guidance}
          disabled={busy}
          onChange={(event) => setGuidance(event.target.value)}
        />
      </GroupedList>
      {error && (
        <p className="wechat-notice" role="alert">
          {error}
        </p>
      )}
    </AppPage>
  );
}

function GroupPersonOption({
  person,
  checked,
  self,
  disabled,
  onChange,
}: {
  person: { name: string; avatar?: { imagePath: string } };
  checked: boolean;
  self?: boolean;
  disabled: boolean;
  onChange(checked: boolean): void;
}) {
  return (
    <ListCell
      title={
        <Checkbox checked={checked} disabled={disabled} onCheckedChange={onChange}>
          <PersonAvatar name={person.name} path={person.avatar?.imagePath} />
          <span>
            {person.name}
            {self ? "（当前帐号）" : ""}
          </span>
        </Checkbox>
      }
    />
  );
}
