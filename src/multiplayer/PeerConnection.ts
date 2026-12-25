// Peer-to-peer WebRTC connection using the multiplayer Durable Object as a signaling relay.
// Clients exchange SDP offers/answers and ICE candidates through room messages.
export class PeerConnection {
  private pc: RTCPeerConnection | null = null;
  private dc: RTCDataChannel | null = null;
  private onMessage: ((data: any) => void) | null = null;
  private onOpen: (() => void) | null = null;
  private onClose: (() => void) | null = null;
  private sendSignal: (payload: any) => void;

  private servers: RTCConfiguration = {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
    ],
  };

  constructor(sendSignal: (payload: any) => void) {
    this.sendSignal = sendSignal;
  }

  async initiate(otherId: string) {
    this.pc = new RTCPeerConnection(this.servers);
    this.dc = this.pc.createDataChannel('game');
    this.setupDataChannel();
    this.setupPeerEvents();
    const offer = await this.pc.createOffer();
    await this.pc.setLocalDescription(offer);
    this.sendSignal({ type: 'offer', sdp: offer.sdp, to: otherId });
  }

  async accept(otherId: string, offer: RTCSessionDescriptionInit) {
    this.pc = new RTCPeerConnection(this.servers);
    this.pc.ondatachannel = (ev) => {
      this.dc = ev.channel;
      this.setupDataChannel();
    };
    this.setupPeerEvents();
    await this.pc.setRemoteDescription(offer);
    const answer = await this.pc.createAnswer();
    await this.pc.setLocalDescription(answer);
    this.sendSignal({ type: 'answer', sdp: answer.sdp, to: otherId });
  }

  async handleSignal(signal: { type: string; sdp?: string; candidate?: any; from?: string; to?: string }) {
    if (!this.pc) return;
    if (signal.type === 'offer') {
      await this.pc.setRemoteDescription({ type: 'offer', sdp: signal.sdp });
      const answer = await this.pc.createAnswer();
      await this.pc.setLocalDescription(answer);
      this.sendSignal({ type: 'answer', sdp: answer.sdp, to: signal.from });
    } else if (signal.type === 'answer') {
      await this.pc.setRemoteDescription({ type: 'answer', sdp: signal.sdp });
    } else if (signal.type === 'candidate' && signal.candidate) {
      await this.pc.addIceCandidate(signal.candidate);
    }
  }

  sendCandidate(candidate: RTCIceCandidateInit, to: string) {
    this.sendSignal({ type: 'candidate', candidate, to });
  }

  send(data: any) {
    if (this.dc && this.dc.readyState === 'open') this.dc.send(JSON.stringify(data));
  }

  private setupPeerEvents() {
    const pc = this.pc;
    if (!pc) return;
    pc.onicecandidate = (ev) => {
      if (ev.candidate) this.sendCandidate(ev.candidate as any, '');
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected') this.onOpen?.();
      if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed') this.onClose?.();
    };
  }

  private setupDataChannel() {
    if (!this.dc) return;
    this.dc.onopen = () => { if (this.onOpen) this.onOpen(); };
    this.dc.onclose = () => { if (this.onClose) this.onClose(); };
    this.dc.onmessage = (ev) => {
      try { if (this.onMessage) this.onMessage(JSON.parse(ev.data)); } catch {}
    };
    this.dc.onerror = () => { if (this.onClose) this.onClose(); };
  }

  close() {
    this.dc?.close();
    this.pc?.close();
    this.pc = null;
    this.dc = null;
  }
}
