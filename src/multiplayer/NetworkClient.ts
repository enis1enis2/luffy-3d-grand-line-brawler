export type NetMsg =
  | { type: 'welcome'; id: string; host: boolean; mode?: string }
  | { type: 'player-joined'; id: string }
  | { type: 'player-left'; id: string }
  | { type: 'player-name'; id: string; name: string }
  | { type: 'input'; from: string; dx: number; dz: number; jump: boolean; attack: string | null; gear: number }
  | { type: 'state'; from: string; x: number; y: number; z: number; rot: number; hp: number; gear: number }
  | { type: 'host-promoted' }
  | { type: 'chat'; from: string; text: string };

export class NetworkClient {
  ws: WebSocket | null = null;
  id: string | null = null;
  isHost = false;
  onMessage: (m: NetMsg) => void = () => {};
  onOpen: () => void = () => {};
  onClose: () => void = () => {};

  connect(roomCode: string, mode = 'coop') {
    const url = `wss://luffy-multiplayer.enispolat64.workers.dev?room=${roomCode}&mode=${mode}`;
    this.ws = new WebSocket(url);
    this.ws.onopen = () => this.onOpen();
    this.ws.onclose = () => this.onClose();
    this.ws.onmessage = (e) => {
      try {
        const msg = JSON.parse(e.data) as NetMsg;
        if (msg.type === 'welcome') { this.id = msg.id; this.isHost = msg.host; }
        this.onMessage(msg);
      } catch {}
    };
  }

  send(msg: Omit<NetMsg, 'from'>) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg));
  }

  close() { this.ws?.close(); this.ws = null; }
}
