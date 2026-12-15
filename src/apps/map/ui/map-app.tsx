import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
} from "react";
import type { MapService } from "../map-service.ts";
import type { MapDocument, MapPoint, MapSnapshot } from "../map.ts";
import { MapCanvas } from "./map-canvas.tsx";
import { MapSearch } from "./map-browser.tsx";
import { MapAgentPanel } from "./map-agent-panel.tsx";
import { MapAgentActions, type MapAction } from "./map-agent-actions.tsx";
import { Page } from "../../../frontend/foundation/page.tsx";
import { NavBar } from "../../../frontend/foundation/nav-bar.tsx";
import { useAgentSheet } from "./use-agent-sheet.ts";
import type { MapModelPreference, ModelConnectionsReader } from "../../settings/public.ts";
import type { MapModelOptions } from "./map-model-selector.tsx";
const EMPTY_IDS: string[] = [];

export function MapApp({
  map,
  connections,
  modelPreference,
  active,
  onHome,
}: {
  map: MapService;
  connections: ModelConnectionsReader;
  modelPreference: MapModelPreference;
  active: boolean;
  onHome: () => void;
}) {
  const state = useSyncExternalStore(map.subscribe, map.getSnapshot);
  const { connections: available } = useSyncExternalStore(
    connections.subscribe,
    connections.getSnapshot,
  );
  const preferredId = useSyncExternalStore(modelPreference.subscribe, modelPreference.getSnapshot);
  const selectedId = available.some((connection) => connection.id === preferredId)
    ? preferredId
    : null;
  useEffect(() => {
    void map.prepare();
  }, [map, state.scopeKey]);
  return (
    <MapWorkspace
      key={JSON.stringify([state.chatId, state.scopeKey])}
      service={map}
      state={state}
      model={{ connections: available, preferredId, selectedId }}
      active={active}
      onHome={onHome}
    />
  );
}

function MapWorkspace({
  service,
  state,
  model,
  active,
  onHome,
}: {
  service: MapService;
  state: MapSnapshot;
  model: MapModelOptions;
  active: boolean;
  onHome: () => void;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedPoint, setSelectedPoint] = useState<MapPoint | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [instruction, setInstruction] = useState("");
  const [action, setAction] = useState<MapAction>(null);
  const sheet = useAgentSheet(detailsOpen);
  const { setSize } = sheet;
  const selectFeature = useCallback(
    (id: string) => {
      setSelectedId(id);
      setSelectedPoint(null);
      setDetailsOpen(true);
      setSize((size) => (size === "collapsed" ? "half" : size));
    },
    [setSize],
  );
  const selectPoint = useCallback(
    (point: MapPoint) => {
      setSelectedPoint(point);
      setSelectedId(null);
      setDetailsOpen(false);
      setSize((size) => (size === "collapsed" ? "half" : size));
    },
    [setSize],
  );
  const clearSelection = useCallback(() => {
    setSelectedId(null);
    setSelectedPoint(null);
    setDetailsOpen(false);
  }, []);
  const document = state.proposal?.map ?? state.map;
  const selected = document.features.find((feature) => feature.id === selectedId);
  const highlightedIds = state.proposal?.affectedIds ?? state.highlightIds;
  const previousFeatures = useMemo(
    () =>
      state.proposal
        ? state.map.features.filter((feature) => {
            const next = document.features.find((entry) => entry.id === feature.id);
            return !next || JSON.stringify(feature.geometry) !== JSON.stringify(next.geometry);
          })
        : [],
    [state.proposal, state.map, document],
  );
  return (
    <>
      <div
        className="map-app"
        inert={action !== null}
        data-agent-size={sheet.size}
        style={{ "--map-agent-height": sheet.cssHeight } as CSSProperties}
      >
        <Page
          layout="immersive"
          navBar={
            <MapHeader
              document={document}
              proposal={state.proposal !== null}
              onHome={onHome}
              onSelect={selectFeature}
            />
          }
        >
          <div className="map-world">
            <MapCanvas
              document={document}
              selectedId={selectedId}
              highlightedIds={highlightedIds}
              previousFeatures={previousFeatures}
              selectedPoint={selectedPoint}
              queryIds={state.proposal ? EMPTY_IDS : state.highlightIds}
              active={active}
              onSelect={selectFeature}
              onPoint={selectPoint}
            />
            <MapAnnotations
              document={document}
              proposal={!!state.proposal}
              onSelect={selectFeature}
            />
          </div>
          <MapAgentPanel
            service={service}
            state={state}
            document={document}
            model={model}
            sheet={sheet}
            instruction={instruction}
            onInstruction={setInstruction}
            onMenu={() => setAction("menu")}
            selected={selected ?? null}
            detailsOpen={detailsOpen}
            selectedPoint={selectedPoint}
            onClearPoint={() => setSelectedPoint(null)}
            onClearSelection={clearSelection}
            onCloseDetails={() => setDetailsOpen(false)}
          />
        </Page>
      </div>
      <MapAgentActions
        active={active}
        action={action}
        onAction={(next) => {
          setAction(next);
          // 二次确认关闭时，原操作表已卸载。等地图解除 inert 后把焦点交回入口。
          if (!next && action === "confirm" && active) {
            queueMicrotask(() =>
              sheet.panelRef.current
                ?.querySelector<HTMLButtonElement>(".map-agent-more")
                ?.focus({ preventScroll: true }),
            );
          }
        }}
        state={state}
        hasDraft={!!instruction}
        selection={selected ? "选中地点" : selectedPoint ? "选中坐标" : null}
        collapsed={sheet.size === "collapsed"}
        onResize={() => setSize(sheet.size === "collapsed" ? "full" : "collapsed")}
        onClear={() => {
          if (service.newConversation()) {
            clearSelection();
            setInstruction("");
          }
        }}
      />
    </>
  );
}

function MapAnnotations({
  document,
  proposal,
  onSelect,
}: {
  document: MapDocument;
  proposal: boolean;
  onSelect(id: string): void;
}) {
  const pending = document.features.filter((feature) => !feature.geometry);
  return (
    <>
      {!document.features.length ? (
        <div className="map-empty">
          <span aria-hidden="true">⌁</span>
          <h2>让世界在这里展开</h2>
          <p>描述一座城、一座岛，或从剧情资料创建第一张地图。</p>
        </div>
      ) : null}
      {pending.length ? (
        <div className="map-pending">
          <span>位置待定</span>
          {pending.map((feature) => (
            <button key={feature.id} onClick={() => onSelect(feature.id)}>
              {feature.name}
            </button>
          ))}
        </div>
      ) : null}
      {proposal ? <span className="map-preview-badge">修改预览 · 尚未保存</span> : null}
      {!pending.length && !proposal && document.features.length ? (
        <span className="map-note">示意地图 · 非实际比例</span>
      ) : null}
    </>
  );
}

function MapHeader({
  document,
  proposal,
  onHome,
  onSelect,
}: {
  document: MapDocument;
  proposal: boolean;
  onHome: () => void;
  onSelect: (id: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const close = useCallback(() => setOpen(false), []);
  const cancel = useCallback(() => {
    setQuery("");
    setOpen(false);
    input.current?.blur();
  }, []);
  const choose = useCallback(
    (id: string) => {
      onSelect(id);
      setQuery("");
      setOpen(false);
      input.current?.blur();
    },
    [onSelect],
  );
  return (
    <NavBar
      back={{ label: "主屏幕", onClick: onHome }}
      center={
        <>
          <h1 className="map-app-title">{document.title}</h1>
          <MapSearch
            document={document}
            query={query}
            open={open}
            inputRef={input}
            onQuery={setQuery}
            onOpen={() => setOpen(true)}
            onClose={close}
            onCancel={cancel}
            onSelect={choose}
          />
        </>
      }
      right={
        open ? null : (
          <span className="map-revision">{proposal ? "预览" : `v${document.revision}`}</span>
        )
      }
    />
  );
}
