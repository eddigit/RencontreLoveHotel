export const SUPPORTED_PROTOCOLS = ['2025-06-18', '2025-03-26', '2024-11-05'] as const

export type JsonRpcId = string | number | null
export type JsonRpcRequest = { jsonrpc: '2.0'; id?: JsonRpcId; method: string; params?: Record<string, unknown> }
export type JsonRpcResponse =
  | { jsonrpc: '2.0'; id: JsonRpcId; result: unknown }
  | { jsonrpc: '2.0'; id: JsonRpcId; error: { code: number; message: string } }

export const RPC_ERRORS = {
  parse: -32700,
  invalidRequest: -32600,
  methodNotFound: -32601,
  invalidParams: -32602,
  internal: -32603
} as const

export function negotiateProtocol(requested: unknown): string {
  return SUPPORTED_PROTOCOLS.find(version => version === requested) || SUPPORTED_PROTOCOLS[0]
}

export function rpcError(id: JsonRpcId, code: number, message: string): JsonRpcResponse {
  return { jsonrpc: '2.0', id, error: { code, message } }
}

export function isJsonRpcRequest(value: unknown): value is JsonRpcRequest {
  return Boolean(value) && typeof value === 'object' &&
    (value as JsonRpcRequest).jsonrpc === '2.0' && typeof (value as JsonRpcRequest).method === 'string'
}
