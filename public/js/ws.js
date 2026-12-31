export class ArenaSocket {
  constructor(onMessage) {
    this.onMessage = onMessage;
    this.ws = null;
    this.closedByApp = false;
    this.queue = [];
    this.connect();
  }

  connect() {
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    this.ws = new WebSocket(`${proto}//${location.host}/ws`);
    this.ws.addEventListener('open', () => {
      while (this.queue.length > 0) {
        this.ws.send(this.queue.shift());
      }
    });
    this.ws.addEventListener('message', (ev) => {
      try {
        const data = JSON.parse(ev.data);
        this.onMessage(data);
      } catch {
        // ignore invalid frames
      }
    });
    this.ws.addEventListener('close', () => {
      if (!this.closedByApp) {
        setTimeout(() => this.connect(), 1800);
      }
    });
  }

  send(payload) {
    const raw = JSON.stringify(payload);
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(raw);
    } else {
      this.queue.push(raw);
    }
  }

  close() {
    this.closedByApp = true;
    this.ws?.close();
  }
}
