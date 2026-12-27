import type { HuddleIceServer, HuddleSignal } from '@robis/shared';
import { candidateOf, isPolite } from './huddle-model.ts';

/**
 * The calls in a huddle: one peer connection to each other person (a mesh),
 * carrying the microphone both ways and a shared screen one way. The
 * handshake goes through the gateway; the sound and the screen go straight
 * between browsers, or through a relay if the operator set one up.
 *
 * Both sides may start a handshake at once (someone shares a screen while
 * the other joins): the "perfect negotiation" pattern sorts that out, with
 * one side polite and giving way, and the other not.
 */

type Peer = {
  id: string;
  pc: RTCPeerConnection;
  polite: boolean;
  makingOffer: boolean;
  ignoreOffer: boolean;
  /** Whether this side's microphone (and screen) has been put on the connection yet. */
  sending: boolean;
  screenSender: RTCRtpSender | null;
  audio: MediaStream | null;
  screen: MediaStream | null;
  /** Handshake messages are dealt with one at a time, in the order they came. */
  queue: Promise<void>;
};

export type RemoteMedia = {
  audio: MediaStream | null;
  screen: MediaStream | null;
  state: RTCPeerConnectionState;
};

export class HuddleMesh {
  private readonly peers = new Map<string, Peer>();
  private microphone: MediaStreamTrack | null;
  private screen: { track: MediaStreamTrack; stream: MediaStream } | null = null;
  private closed = false;

  constructor(
    private readonly you: string,
    private readonly iceServers: HuddleIceServer[],
    private local: MediaStream,
    private readonly events: {
      /** A handshake message for one other person, to go through the gateway. */
      signal: (to: string, signal: HuddleSignal) => void;
      /** Someone's sound, screen or connection changed. */
      changed: () => void;
    },
  ) {
    this.microphone = local.getAudioTracks()[0] ?? null;
  }

  /** Call someone already in the huddle as you join it. */
  call(id: string): void {
    if (this.closed || this.peers.has(id)) return;
    this.startSending(this.open(id));
  }

  /** People gone from the huddle: their connections close. */
  keepOnly(ids: ReadonlySet<string>): void {
    for (const [id, peer] of this.peers) {
      if (ids.has(id)) continue;
      peer.pc.close();
      this.peers.delete(id);
      this.events.changed();
    }
  }

  /** A handshake message from someone in the huddle. */
  receive(from: string, signal: HuddleSignal): void {
    if (this.closed) return;
    const peer = this.peers.get(from) ?? this.open(from);
    peer.queue = peer.queue
      .then(() => this.handle(peer, signal))
      .catch((error: unknown) => {
        // A failed step leaves this one call down, and says so on its card.
        console.warn('huddle: a handshake step failed', error);
        this.events.changed();
      });
  }

  /** Another microphone chosen: every call carries the new one, with no new handshake. */
  async switchMicrophone(stream: MediaStream): Promise<void> {
    const track = stream.getAudioTracks()[0] ?? null;
    if (track && this.microphone) track.enabled = this.microphone.enabled;
    this.local = stream;
    this.microphone = track;
    await Promise.all(
      [...this.peers.values()].map(async (peer) => {
        const line = peer.pc
          .getTransceivers()
          .find((transceiver) => transceiver.receiver.track.kind === 'audio');
        if (line && peer.sending) await line.sender.replaceTrack(track);
      }),
    );
  }

  /** Share a screen with everyone in the huddle (one sharer at a time, as the gateway decides). */
  shareScreen(track: MediaStreamTrack): void {
    this.screen = { track, stream: new MediaStream([track]) };
    for (const peer of this.peers.values()) {
      if (peer.sending) this.addScreen(peer);
    }
  }

  stopScreen(): void {
    const screen = this.screen;
    this.screen = null;
    screen?.track.stop();
    for (const peer of this.peers.values()) {
      if (!peer.screenSender) continue;
      try {
        peer.pc.removeTrack(peer.screenSender);
      } catch {
        // The connection closed meanwhile: nothing left to take it from.
      }
      peer.screenSender = null;
    }
  }

  /** What is heard and seen from each other person, by peer id. */
  media(): ReadonlyMap<string, RemoteMedia> {
    return new Map(
      [...this.peers.values()].map((peer) => [
        peer.id,
        { audio: peer.audio, screen: peer.screen, state: peer.pc.connectionState },
      ]),
    );
  }

  close(): void {
    this.closed = true;
    this.stopScreen();
    for (const peer of this.peers.values()) peer.pc.close();
    this.peers.clear();
  }

  private open(id: string): Peer {
    const pc = new RTCPeerConnection({ iceServers: this.iceServers });
    const peer: Peer = {
      id,
      pc,
      polite: isPolite(this.you, id),
      makingOffer: false,
      ignoreOffer: false,
      sending: false,
      screenSender: null,
      audio: null,
      screen: null,
      queue: Promise.resolve(),
    };
    pc.onicecandidate = ({ candidate }) => {
      if (candidate?.candidate) {
        this.events.signal(id, { kind: 'candidate', candidate: candidateOf(candidate) });
      }
    };
    pc.ontrack = ({ track, streams }) => {
      if (track.kind === 'audio') peer.audio = streams[0] ?? new MediaStream([track]);
      else peer.screen = new MediaStream([track]);
      this.events.changed();
    };
    pc.onnegotiationneeded = () => {
      peer.queue = peer.queue
        .then(() => this.offer(peer))
        .catch((error: unknown) => {
          console.warn('huddle: an offer failed', error);
        });
    };
    pc.onconnectionstatechange = () => {
      // A connection that broke tries other routes before giving up.
      if (pc.connectionState === 'failed') pc.restartIce();
      this.events.changed();
    };
    this.peers.set(id, peer);
    return peer;
  }

  private async offer(peer: Peer): Promise<void> {
    if (this.closed) return;
    try {
      peer.makingOffer = true;
      await peer.pc.setLocalDescription();
      this.sendDescription(peer);
    } finally {
      peer.makingOffer = false;
    }
  }

  private sendDescription(peer: Peer) {
    const description = peer.pc.localDescription;
    if (!description || (description.type !== 'offer' && description.type !== 'answer')) return;
    this.events.signal(peer.id, {
      kind: 'description',
      description: { type: description.type, sdp: description.sdp },
    });
  }

  private async handle(peer: Peer, signal: HuddleSignal): Promise<void> {
    if (signal.kind === 'candidate') {
      try {
        await peer.pc.addIceCandidate(signal.candidate);
      } catch (error) {
        // A candidate for an offer this side ignored is expected to fail.
        if (!peer.ignoreOffer) throw error;
      }
      return;
    }
    const { description } = signal;
    const collision =
      description.type === 'offer' && (peer.makingOffer || peer.pc.signalingState !== 'stable');
    peer.ignoreOffer = !peer.polite && collision;
    if (peer.ignoreOffer) return;
    await peer.pc.setRemoteDescription(description);
    if (description.type !== 'offer') return;
    // Answering a first call: the microphone goes on the line it offered.
    this.startSending(peer);
    await peer.pc.setLocalDescription();
    this.sendDescription(peer);
  }

  private startSending(peer: Peer) {
    if (peer.sending) return;
    peer.sending = true;
    if (this.microphone) peer.pc.addTrack(this.microphone, this.local);
    if (this.screen) this.addScreen(peer);
  }

  private addScreen(peer: Peer) {
    if (!this.screen || peer.screenSender) return;
    peer.screenSender = peer.pc.addTrack(this.screen.track, this.screen.stream);
  }
}
