import { describe, it, expect, beforeEach } from 'vitest';
import { NetworkClient } from '../src/multiplayer/NetworkClient';

class FakeWebSocket {
  static instances: FakeWebSocket[] = [];
  readyState = 0;
  onopen: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onmessage: ((e: any) => void) | null = null;
  sent: string[] = [];
  url: string;
  constructor(url: string) {
    this.url = url;
    FakeWebSocket.instances.push(this);
  }
  send(data: string) { this.sent.push(data); }
  close() { this.readyState = 3; }
  // helpers
  open() { this.readyState = 1; this.onopen?.(); }
  emit(data: string) { this.onmessage?.({ data }); }
}

beforeEach(() => {
  (globalThis as any).WebSocket = FakeWebSocket;
  FakeWebSocket.instances = [];
});

describe('NetworkClient', () => {
  it('connect builds ws url with room and mode', () => {
    const c = new NetworkClient();
    c.connect('ABCD', 'pvp');
    const ws = FakeWebSocket.instances[0];
    expect(ws.url).toContain('room=ABCD');
    expect(ws.url).toContain('mode=pvp');
  });

  it('welcome sets id and host and emits onMessage', () => {
    const c = new NetworkClient();
    let got: any = null;
    c.onMessage = (m) => (got = m);
    c.connect('ABCD');
    FakeWebSocket.instances[0].open();
    FakeWebSocket.instances[0].emit(JSON.stringify({ type: 'welcome', id: 'abc', host: true, mode: 'coop' }));
    expect(c.id).toBe('abc');
    expect(c.isHost).toBe(true);
    expect(got.type).toBe('welcome');
  });

  it('state messages are relayed to onMessage', () => {
    const c = new NetworkClient();
    const states: any[] = [];
    c.onMessage = (m) => states.push(m);
    c.connect('ABCD');
    FakeWebSocket.instances[0].emit(JSON.stringify({ type: 'state', from: 'x', x: 1, y: 2, z: 3, rot: 0, hp: 50, gear: 2 }));
    expect(states[0].type).toBe('state');
    expect(states[0].x).toBe(1);
  });

  it('send ignores when not open', () => {
    const c = new NetworkClient();
    c.connect('ABCD');
    FakeWebSocket.instances[0].readyState = 0;
    c.send({ type: 'chat', text: 'hi' } as any);
    expect(FakeWebSocket.instances[0].sent.length).toBe(0);
  });
});
