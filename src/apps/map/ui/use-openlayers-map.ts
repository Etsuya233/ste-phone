import { useEffect, useRef } from "react";
import { unByKey } from "ol/Observable.js";
import type { MapDocument, MapFeature, MapPoint } from "../map.ts";
import { OpenLayersMapScene } from "./map-ol-scene.ts";

interface MapInput {
  document: MapDocument;
  previousFeatures: MapFeature[];
  selectedId: string | null;
  highlightedIds: string[];
  selectedPoint: MapPoint | null;
  queryIds: string[];
  active: boolean;
  onSelect: (id: string) => void;
  onPoint: (point: MapPoint) => void;
}

/** One OL Map per mounted workspace; data and selection have separate update paths. */
export function useOpenLayersMap(input: MapInput) {
  const container = useRef<HTMLDivElement>(null);
  const scene = useRef<OpenLayersMapScene | null>(null);
  const active = useRef(input.active);
  active.current = input.active;
  const pendingView = useRef<
    { kind: "selected"; id: string } | { kind: "query"; ids: string[] } | null
  >(null);
  const callbacks = useRef({ onSelect: input.onSelect, onPoint: input.onPoint });
  callbacks.current = { onSelect: input.onSelect, onPoint: input.onPoint };

  // 尺寸变化、初次挂载和地图更新共用一次取景。等助手面板测完高度再定位。
  const frame = useRef<number | null>(null);
  const scheduleView = () => {
    if (frame.current !== null) {
      return;
    }
    frame.current = requestAnimationFrame(() => {
      frame.current = null;
      const current = scene.current!;
      if (!active.current || !current.updateViewport()) {
        // 后台或助手全屏时保留最新定位请求，重新可见后执行。
        return;
      }
      const intent = pendingView.current;
      if (intent?.kind === "query") {
        current.fitQuery(intent.ids);
      } else if (intent?.kind === "selected") {
        current.panToFeature(intent.id);
      }
      pendingView.current = null;
      current.fitInitial();
    });
  };

  useEffect(() => {
    const current = new OpenLayersMapScene(container.current!, input.document);
    scene.current = current;
    const observer = new ResizeObserver(scheduleView);
    observer.observe(container.current!);
    observer.observe(container.current!.parentElement!);
    const click = current.map.on("singleclick", (event) => {
      const feature = current.map.forEachFeatureAtPixel(
        event.pixel,
        (candidate, layer) => (current.isSemanticLayer(layer) ? candidate : undefined),
        { hitTolerance: 12 },
      );
      const id = feature?.get("mapId") as string | undefined;
      if (id) {
        callbacks.current.onSelect(id);
      } else {
        callbacks.current.onPoint([
          Math.round(event.coordinate[0]!),
          Math.round(event.coordinate[1]!),
        ]);
      }
    });
    return () => {
      observer.disconnect();
      if (frame.current !== null) {
        cancelAnimationFrame(frame.current);
        frame.current = null;
      }
      unByKey(click);
      current.destroy();
      scene.current = null;
    };
  }, []);

  useEffect(() => {
    scene.current!.updateDocument(input.document, input.previousFeatures);
  }, [input.document, input.previousFeatures]);
  useEffect(() => {
    scene.current!.updateSelection(input.selectedId, input.highlightedIds, input.selectedPoint);
  }, [input.selectedId, input.highlightedIds, input.selectedPoint]);
  useEffect(() => {
    if (input.selectedId) {
      pendingView.current = { kind: "selected", id: input.selectedId };
      scheduleView();
    }
  }, [input.selectedId]);
  useEffect(() => {
    if (input.queryIds.length) {
      pendingView.current = { kind: "query", ids: input.queryIds };
      scheduleView();
    } else if (pendingView.current?.kind === "query") {
      pendingView.current = null;
    }
  }, [input.queryIds]);
  useEffect(() => {
    if (input.active) {
      scheduleView();
    }
  }, [input.active, input.document]);

  return { container, fit: () => scene.current!.fit() };
}
