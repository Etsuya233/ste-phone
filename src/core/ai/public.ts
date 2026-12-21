import type { StreamFn } from "@earendil-works/pi-agent-core";
import type { AppId } from "../launcher/catalog.ts";
export type { StreamFn } from "@earendil-works/pi-agent-core";
export interface AiConnection {
  readonly id: string;
  readonly baseUrl: string;
  readonly apiKey: string;
  readonly customHeaders: Readonly<Record<string, string>>;
}
export interface AiOperation {
  readonly operation: string;
  readonly app: AppId;
  readonly seat?: number;
  readonly onRequest?: (requestId: string) => void;
}

export interface AiTransport {
  createStream(connection: AiConnection, options?: AiOperation): StreamFn;
}
