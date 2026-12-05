export function install(rt) {
  // 删除时登记会话所有者；手机不能借此读取未登记的 Classic 或其他会话。
  rt.conversationArchives = async (action, body, signal) => {
    await rt.load()
    const archives = rt.state.deletedBots ?? []
    if (action === 'list') return { archives: archives.map(({ id, name, deletedAt, sessionIds }) => ({ id, name, deletedAt, sessionIds })) }
    if (action !== 'read') throw new Error('Unknown archive action')
    const archive = archives.find(entry => entry.id === body.botId)
    if (!archive || typeof body.sessionId !== 'string' || !archive.sessionIds.includes(body.sessionId)) {
      throw Object.assign(new Error('This session does not belong to a retained Bot archive'), { code: 'bot/not-found' })
    }
    const page = await rt.sessionEndpoint('page', { sessionId: body.sessionId, beforeSeq: body.beforeSeq, maxMessages: 50 }, signal)
    const messages = []
    for (const { event } of page.records ?? []) {
      const role = event?.type === 'user/message' ? 'user' : event?.type === 'assistant/message' ? 'assistant' : null
      if (!role) continue
      const content = event.data?.message?.content ?? event.data?.content
      const text = typeof content === 'string' ? content : Array.isArray(content) ? content.filter(part => part.type === 'text').map(part => part.text ?? '').join('\n') : ''
      if (text) messages.push({ role, seq: event.seq, text: rt.redactSecrets?.(text) ?? text })
    }
    const sequences = (page.records ?? []).map(record => record.event?.seq).filter(Number.isSafeInteger)
    return { messages, hasMore: page.hasMore === true, beforeSeq: sequences.length ? Math.min(...sequences) : null }
  }
}
