import type { StreamFn } from "@earendil-works/pi-agent-core";
import type { AppId } from "../launcher/catalog.ts";
export type { StreamFn } from "@earendil-works/pi-agent-core";
export interface AiConnection {
  /** 与模型和上游地址一起限定思考及签名的回传范围。 */
  readonly id: string;
  readonly baseUrl: string;
  readonly apiKey: string;
  readonly customHeaders: Readonly<Record<string, string>>;
}
export interface AiOperation {
  readonly operation: string;
  readonly app: AppId;
  readonly toolChoice?: "required" | "auto";
  /** 私有会话只记录请求的运行信息，不向日志发送消息或原始诊断。 */
  readonly metadataOnly?: boolean;
  readonly seat?: number;
  readonly onRequest?: (requestId: string) => void;
}

export interface AiTransport {
  createStream(connection: AiConnection, options?: AiOperation): StreamFn;
}
