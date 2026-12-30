export type MessageFocusRequest = {scope: 'dm' | 'group'; targetId: string; messageId: string};

// Demande « afficher ce message dans la conversation », posée depuis l'écran d'options (recherche)
// puis consommée par la conversation quand elle reprend le focus.
class MessageFocusService {
  private pending: MessageFocusRequest | null = null;

  request(request: MessageFocusRequest) {
    this.pending = request;
  }

  consume(scope: 'dm' | 'group', targetId: string): MessageFocusRequest | null {
    const request = this.pending;
    if (!request || request.scope !== scope || request.targetId !== targetId) return null;
    this.pending = null;
    return request;
  }
}

export default new MessageFocusService();
