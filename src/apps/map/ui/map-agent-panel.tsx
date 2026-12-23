import { Button } from "../../../frontend/foundation/button.tsx";
import { useEffect, useRef } from "react";
import type { MapDocument, MapFeature, MapPoint, MapSnapshot } from "../map.ts";
import type { MapService } from "../map-service.ts";
import { MapAgentComposer } from "./map-agent-composer.tsx";
import { MapAgentConversation } from "./map-agent-conversation.tsx";
import { MapFeatureDetails } from "./map-browser.tsx";
import type { MapModelOptions } from "./map-model-selector.tsx";
import type { AgentSheetSize, useAgentSheet } from "./use-agent-sheet.ts";

type AgentSheet = ReturnType<typeof useAgentSheet>;

export function MapAgentPanel({
  service,
  state,
  document,
  model,
  sheet,
  instruction,
  onInstruction,
  onMenu,
  selected,
  detailsOpen,
  selectedPoint,
  onClearPoint,
  onClearSelection,
  onCloseDetails,
}: {
  service: MapService;
  state: MapSnapshot;
  document: MapDocument;
  model: MapModelOptions;
  sheet: AgentSheet;
  instruction: string;
  onInstruction(value: string): void;
  onMenu(): void;
  selected: MapFeature | null;
  detailsOpen: boolean;
  selectedPoint: MapPoint | null;
  onClearPoint: () => void;
  onClearSelection: () => void;
  onCloseDetails: () => void;
}) {
  const body = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const busy = state.status !== "idle";
  const canRequest = model.selectedId !== null;
  const selectedKey = selected?.id ?? null;

  useEffect(() => {
    if (detailsOpen) {
      return;
    }
    const element = body.current;
    if (!element) {
      return;
    }
    const hasContent =
      state.conversation.length > 0 || state.proposal !== null || state.error !== null;
    if (!hasContent) {
      follow.current = true;
      element.scrollTop = 0;
      return;
    }
    if (follow.current) {
      element.scrollTop = element.scrollHeight;
    }
  }, [state.conversation, state.proposal, state.error, detailsOpen]);

  useEffect(() => {
    if (detailsOpen && selectedKey && body.current) {
      body.current.scrollTop = 0;
    }
  }, [detailsOpen, selectedKey]);

  const submit = () => {
    if (!instruction.trim() || busy || !canRequest) {
      return;
    }
    follow.current = true;
    onInstruction("");
    void service.request({
      instruction,
      selectedId: selectedKey ?? undefined,
      selectedPoint: selectedPoint ?? undefined,
    });
  };

  return (
    <section
      ref={sheet.panelRef}
      className="map-agent"
      aria-label="地图助手"
      data-size={sheet.size}
      data-dragging={sheet.height !== null}
    >
      <MapAgentHeader
        state={state}
        detailsOpen={detailsOpen}
        size={sheet.size}
        onMenu={onMenu}
        onToggleSize={sheet.toggleFull}
        onStop={() => service.cancel()}
        handlers={sheet.handlers}
      />
      <div
        className="map-agent-body"
        ref={body}
        onScroll={() => {
          const element = body.current;
          if (element) {
            follow.current = element.scrollHeight - element.scrollTop - element.clientHeight < 40;
          }
        }}
      >
        {detailsOpen && selected ? (
          <MapFeatureDetails feature={selected} document={document} onClose={onCloseDetails} />
        ) : (
          <MapAgentConversation service={service} state={state} />
        )}
      </div>
      {detailsOpen && selected ? null : (
        <MapAgentComposer
          service={service}
          state={state}
          model={model}
          selectedName={selected?.name ?? null}
          selectedPoint={selectedPoint}
          instruction={instruction}
          onInstruction={onInstruction}
          onSubmit={submit}
          onClearPoint={onClearPoint}
          onClearSelection={onClearSelection}
        />
      )}
    </section>
  );
}

function MapAgentHeader({
  state,
  detailsOpen,
  size,
  onMenu,
  onToggleSize,
  onStop,
  handlers,
}: {
  state: MapSnapshot;
  detailsOpen: boolean;
  size: AgentSheetSize;
  onMenu: () => void;
  onToggleSize: () => void;
  onStop: () => void;
  handlers: AgentSheet["handlers"];
}) {
  const busy = state.status !== "idle";
  const canStop = state.status === "reading" || state.status === "generating";
  const detailLabel = detailsOpen && !busy;

  return (
    <header className="map-agent-header" {...handlers}>
      <span className="map-agent-grip" aria-hidden="true" />
      <div className="map-agent-heading">
        <strong>地图助手</strong>
        <span className="map-agent-state" data-status={detailLabel ? "detail" : agentTone(state)}>
          <span>{detailLabel ? "地点详情" : agentStatus(state)}</span>
        </span>
      </div>
      <div className="map-agent-header-actions">
        {canStop ? (
          <Button type="button" variant="danger" onClick={onStop}>
            停止
          </Button>
        ) : null}
        <Button type="button" onClick={onToggleSize}>
          {size === "full" ? "半屏" : size === "collapsed" ? "展开" : "全屏"}
        </Button>
        {busy ? null : (
          <Button
            type="button"
            className="map-agent-more"
            aria-label="更多操作"
            aria-haspopup="dialog"
            onClick={onMenu}
          >
            ⋯
          </Button>
        )}
      </div>
    </header>
  );
}

function agentTone(state: MapSnapshot): "idle" | "busy" | "pending" | "error" {
  const last = state.conversation.at(-1);
  if (state.error || last?.status === "failed") {
    return "error";
  }
  if (state.proposal) {
    return "pending";
  }
  return state.status === "idle" ? "idle" : "busy";
}

function agentStatus(state: MapSnapshot): string {
  if (state.status === "reading") {
    return "读取资料中…";
  }
  if (state.status === "generating") {
    return state.progress ?? "正在构思…";
  }
  if (state.status === "saving") {
    return "保存中…";
  }
  if (state.error) {
    return state.error.message;
  }
  const last = state.conversation.at(-1);
  if (last?.status === "failed") {
    return "上次任务失败";
  }
  if (last?.status === "cancelled") {
    return "已停止";
  }
  if (state.proposal) {
    return "有待确认的修改";
  }
  return state.conversation.length ? "已完成" : "描述世界或询问地图";
}
