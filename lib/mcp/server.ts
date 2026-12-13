import type { McpAgent } from '@/lib/mcp/auth'
import { callTool, listTools } from '@/lib/mcp/tools'
import {
  isJsonRpcRequest, negotiateProtocol, rpcError, RPC_ERRORS,
  type JsonRpcRequest, type JsonRpcResponse
} from '@/lib/mcp/protocol'

const INSTRUCTIONS = [
  'Serveur de modération, d’animation et de pilotage pour la plateforme Joug.',
  'Commencez par platform_overview puis moderation_queue_list. Lisez le dossier (moderation_case_get) avant toute décision ; si une conversation est rattachée, lisez-la avec moderation_conversation_read.',
  'Relance : members_search pour cibler, broadcast_preview puis broadcast_send pour une annonce dans l’application. L’e-mail groupé reste réservé à un humain.',
  'Événements : events_list, event_create (brouillon), event_set_publication pour publier. Tendances : stats_timeseries.',
  'Toute action d’écriture exige un motif détaillé et est journalisée. Les comptes administrateurs et modérateurs sont protégés.',
  'En cas de doute sur une sanction lourde (bannissement), préférez une suspension ou une escalade vers un humain.'
].join(' ')

export async function handleRpc(message: JsonRpcRequest, agent: McpAgent): Promise<JsonRpcResponse | null> {
  const isNotification = message.id === undefined
  const id = message.id ?? null
  switch (message.method) {
    case 'initialize':
      return {
        jsonrpc: '2.0', id,
        result: {
          protocolVersion: negotiateProtocol(message.params?.protocolVersion),
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: 'joug-moderation', version: '1.1.0' },
          instructions: INSTRUCTIONS
        }
      }
    case 'ping':
      return { jsonrpc: '2.0', id, result: {} }
    case 'tools/list':
      return { jsonrpc: '2.0', id, result: { tools: listTools() } }
    case 'tools/call': {
      const name = message.params?.name
      if (typeof name !== 'string') return rpcError(id, RPC_ERRORS.invalidParams, 'Nom d’outil manquant')
      return { jsonrpc: '2.0', id, result: await callTool(name, message.params?.arguments, agent) }
    }
    default:
      if (isNotification || message.method.startsWith('notifications/')) return null
      return rpcError(id, RPC_ERRORS.methodNotFound, `Méthode inconnue : ${message.method}`)
  }
}

export async function handlePayload(payload: unknown, agent: McpAgent): Promise<JsonRpcResponse | JsonRpcResponse[] | null> {
  if (Array.isArray(payload)) {
    const responses = (await Promise.all(payload.map(item => handleSingle(item, agent)))).filter((r): r is JsonRpcResponse => r !== null)
    return responses.length ? responses : null
  }
  return handleSingle(payload, agent)
}

async function handleSingle(item: unknown, agent: McpAgent) {
  if (!isJsonRpcRequest(item)) return rpcError(null, RPC_ERRORS.invalidRequest, 'Requête JSON-RPC invalide')
  try {
    return await handleRpc(item, agent)
  } catch (error) {
    console.error('[mcp] erreur interne', error instanceof Error ? error.message : error)
    return rpcError(item.id ?? null, RPC_ERRORS.internal, 'Erreur interne')
  }
}
