'use client';

import {
  type HuddlePerson,
  type HuddlePlace,
  type HuddleServerMessage,
  huddleKey,
  samePlace,
} from '@robis/shared';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLive } from '../workspace/live.tsx';
import { HuddleMesh, type RemoteMedia } from './huddle-mesh.ts';
import { LevelMeters } from './huddle-meters.ts';
import {
  type HuddleProblem,
  isPushToTalk,
  JOIN_WAIT_MS,
  METER_EVERY_MS,
  microphoneConstraints,
  microphoneProblem,
  othersIn,
  PUSH_TO_TALK_KEY,
  sameLevels,
  withPeople,
} from './huddle-model.ts';

/**
 * Your part in a voice huddle, for the whole workspace frame: one huddle
 * at a time, kept while you move around the app, ended when you leave it,
 * the connection drops or the page closes. The microphone is asked for on
 * Join and nowhere else; nothing heard is recorded or kept.
 */

export type HuddleSession = {
  place: HuddlePlace;
  /** What to call where it is: `#general`, or who a conversation is with. */
  label: string;
  phase: 'asking' | 'joining' | 'in';
  /** Your peer id once in. */
  you: string | null;
  people: HuddlePerson[];
  muted: boolean;
  /** Holding the push-to-talk key while muted. */
  talking: boolean;
  sharing: boolean;
};

/** Your own voice's key among the levels. */
export const YOU = 'you';

type Resources = {
  stream: MediaStream | null;
  mesh: HuddleMesh | null;
  meters: LevelMeters | null;
  joinTimer: ReturnType<typeof setTimeout> | undefined;
};

function release(resources: Resources) {
  clearTimeout(resources.joinTimer);
  resources.mesh?.close();
  resources.meters?.close();
  for (const track of resources.stream?.getTracks() ?? []) track.stop();
  resources.stream = null;
  resources.mesh = null;
  resources.meters = null;
}

/** A huddle about to start: the microphone is being asked for. */
function askingAt(place: HuddlePlace, label: string): HuddleSession {
  return {
    place,
    label,
    phase: 'asking',
    you: null,
    people: [],
    muted: false,
    talking: false,
    sharing: false,
  };
}

/** The microphone, asked for now and only now, or why it could not be had. */
async function askForMicrophone(deviceId: string | null): Promise<MediaStream | HuddleProblem> {
  try {
    return await navigator.mediaDevices.getUserMedia(microphoneConstraints(deviceId));
  } catch (error) {
    return microphoneProblem(error);
  }
}

/** A stream not wanted after all is let go; a problem is nothing to let go. */
function stopAll(stream: MediaStream | HuddleProblem) {
  if (!(stream instanceof MediaStream)) return;
  for (const track of stream.getTracks()) track.stop();
}

function micOf(resources: Resources): MediaStreamTrack | null {
  return resources.stream?.getAudioTracks()[0] ?? null;
}

export function useHuddleSession(workspaceId: string) {
  const { subscribeHuddle, sendHuddle, state } = useLive();
  const [known, setKnown] = useState<ReadonlyMap<string, readonly HuddlePerson[]>>(new Map());
  const [session, setSession] = useState<HuddleSession | null>(null);
  const [problem, setProblem] = useState<HuddleProblem | null>(null);
  const [media, setMedia] = useState<ReadonlyMap<string, RemoteMedia>>(new Map());
  const [levels, setLevels] = useState<Record<string, number>>({});
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [deviceId, setDeviceId] = useState<string | null>(null);
  const resources = useRef<Resources>({
    stream: null,
    mesh: null,
    meters: null,
    joinTimer: undefined,
  });
  const sessionRef = useRef(session);
  sessionRef.current = session;
  // The session now, for the handlers that run before the next render reads it.
  const put = useCallback((next: HuddleSession | null) => {
    sessionRef.current = next;
    setSession(next);
  }, []);

  const end = useCallback(
    (why: HuddleProblem | null) => {
      release(resources.current);
      put(null);
      setMedia(new Map());
      setLevels({});
      setProblem(why);
    },
    [put],
  );

  const leave = useCallback(() => {
    if (!sessionRef.current) return;
    sendHuddle({ type: 'huddle.leave' });
    end(null);
  }, [sendHuddle, end]);

  // A new workspace starts with none heard of; leaving the frame leaves the huddle.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs once per workspace
  useEffect(() => {
    setKnown(new Map());
    return () => {
      if (sessionRef.current) sendHuddle({ type: 'huddle.leave' });
      release(resources.current);
      put(null);
    };
  }, [workspaceId]);

  // A dropped connection ends the huddle: the gateway let it go too.
  useEffect(() => {
    if (state !== 'live' && sessionRef.current) end('lost');
  }, [state, end]);

  const onMessage = useHuddleMessages({
    workspaceId,
    resources,
    sessionRef,
    setKnown,
    setSession: put,
    setMedia,
    setProblem,
    end,
    sendHuddle,
  });
  useEffect(() => subscribeHuddle(onMessage), [subscribeHuddle, onMessage]);

  useMeters(session?.phase === 'in', resources, media, setLevels);
  useDevices(session?.phase === 'in', setDevices);
  usePushToTalk(session, resources, put);

  /** The microphone is on: ask the gateway to let you in, and give up if it does not answer. */
  const enter = useCallback(
    (asking: HuddleSession, stream: MediaStream) => {
      resources.current.stream = stream;
      put({ ...asking, phase: 'joining' });
      if (!sendHuddle({ type: 'huddle.join', place: asking.place })) return end('lost');
      resources.current.joinTimer = setTimeout(() => {
        if (sessionRef.current?.phase === 'joining') end('failed');
      }, JOIN_WAIT_MS);
    },
    [sendHuddle, end, put],
  );

  const join = useCallback(
    async (place: HuddlePlace, label: string) => {
      const current = sessionRef.current;
      if (current && samePlace(current.place, place)) return;
      if (current) leave();
      setProblem(null);
      const asking = askingAt(place, label);
      put(asking);
      const stream = await askForMicrophone(deviceId);
      // Left, or another chosen, while the browser asked.
      if (sessionRef.current !== asking) return stopAll(stream);
      if (!(stream instanceof MediaStream)) return end(stream);
      enter(asking, stream);
    },
    [deviceId, leave, end, enter, put],
  );

  const toggleMute = useCallback(() => {
    const mic = micOf(resources.current);
    const current = sessionRef.current;
    if (!mic || !current) return;
    const muted = !current.muted;
    mic.enabled = !muted;
    put({ ...current, muted, talking: false });
    sendHuddle({ type: 'huddle.update', muted });
  }, [sendHuddle, put]);

  const stopShare = useCallback(() => {
    resources.current.mesh?.stopScreen();
    const current = sessionRef.current;
    if (!current?.sharing) return;
    put({ ...current, sharing: false });
    sendHuddle({ type: 'huddle.update', sharing: false });
  }, [sendHuddle, put]);

  const share = useCallback(async () => {
    const mesh = resources.current.mesh;
    if (!mesh || sessionRef.current?.sharing) return;
    if (typeof navigator.mediaDevices?.getDisplayMedia !== 'function') return setProblem('noShare');
    let track: MediaStreamTrack | undefined;
    try {
      const screen = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      track = screen.getVideoTracks()[0];
    } catch (error) {
      // Choosing nothing in the browser's picker is not a problem to report.
      if (!(error instanceof DOMException && error.name === 'NotAllowedError')) {
        setProblem('noShare');
      }
      return;
    }
    const current = sessionRef.current;
    if (!track || !current || resources.current.mesh !== mesh) {
      track?.stop();
      return;
    }
    // The browser's own Stop sharing ends it here too.
    track.addEventListener('ended', stopShare, { once: true });
    mesh.shareScreen(track);
    put({ ...current, sharing: true });
    sendHuddle({ type: 'huddle.update', sharing: true });
  }, [sendHuddle, stopShare, put]);

  const chooseDevice = useCallback(async (id: string) => {
    setDeviceId(id);
    const mesh = resources.current.mesh;
    if (!mesh) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia(microphoneConstraints(id));
      const before = resources.current.stream;
      await mesh.switchMicrophone(stream);
      resources.current.stream = stream;
      for (const track of before?.getTracks() ?? []) track.stop();
      setMedia(mesh.media());
    } catch (error) {
      setProblem(microphoneProblem(error));
    }
  }, []);

  const look = useCallback(
    (place: HuddlePlace) => {
      sendHuddle({ type: 'huddle.look', place });
    },
    [sendHuddle],
  );

  const peopleAt = useCallback(
    (place: HuddlePlace) => known.get(huddleKey(workspaceId, place)),
    [known, workspaceId],
  );

  return useMemo(
    () => ({
      workspaceId,
      session,
      problem,
      dismissProblem: () => setProblem(null),
      media,
      levels,
      devices,
      deviceId,
      peopleAt,
      look,
      join,
      leave,
      toggleMute,
      share,
      stopShare,
      chooseDevice,
      canShare:
        typeof navigator !== 'undefined' &&
        typeof navigator.mediaDevices?.getDisplayMedia === 'function',
    }),
    [
      workspaceId,
      session,
      problem,
      media,
      levels,
      devices,
      deviceId,
      peopleAt,
      look,
      join,
      leave,
      toggleMute,
      share,
      stopShare,
      chooseDevice,
    ],
  );
}

export type HuddleControls = ReturnType<typeof useHuddleSession>;

/** What the gateway says about huddles, acted on. */
function useHuddleMessages(parts: {
  workspaceId: string;
  resources: { current: Resources };
  sessionRef: { current: HuddleSession | null };
  setKnown: (
    update: (
      known: ReadonlyMap<string, readonly HuddlePerson[]>,
    ) => ReadonlyMap<string, readonly HuddlePerson[]>,
  ) => void;
  setSession: (session: HuddleSession | null) => void;
  setMedia: (media: ReadonlyMap<string, RemoteMedia>) => void;
  setProblem: (problem: HuddleProblem | null) => void;
  end: (why: HuddleProblem | null) => void;
  sendHuddle: ReturnType<typeof useLive>['sendHuddle'];
}) {
  const latest = useRef(parts);
  latest.current = parts;
  return useCallback((message: HuddleServerMessage) => {
    const p = latest.current;
    const current = p.sessionRef.current;
    const here = (place: HuddlePlace) => current !== null && samePlace(current.place, place);
    switch (message.type) {
      case 'huddle.state': {
        p.setKnown((known) => withPeople(known, p.workspaceId, message.place, message.people));
        if (!here(message.place) || current?.phase !== 'in' || !current.you) return;
        const others = othersIn(message.people, current.you);
        p.resources.current.mesh?.keepOnly(new Set(others.map((person) => person.peerId)));
        const next = { ...current, people: message.people };
        p.setSession(next);
        return;
      }
      case 'huddle.joined':
        return joined(p, message);
      case 'huddle.ended':
        if (here(message.place)) p.end(message.reason);
        return;
      case 'huddle.refused':
        return refused(p, message.reason);
      case 'huddle.signal':
        p.resources.current.mesh?.receive(message.from, message.signal);
        return;
    }
  }, []);
}

type MessageParts = Parameters<typeof useHuddleMessages>[0];

/** In: the calls start, to everyone already there. */
function joined(p: MessageParts, message: Extract<HuddleServerMessage, { type: 'huddle.joined' }>) {
  const current = p.sessionRef.current;
  const stream = p.resources.current.stream;
  if (current?.phase !== 'joining' || !samePlace(current.place, message.place) || !stream) {
    // Joined somewhere no longer wanted: out again.
    p.sendHuddle({ type: 'huddle.leave' });
    return;
  }
  clearTimeout(p.resources.current.joinTimer);
  const mesh = new HuddleMesh(message.you, message.iceServers, stream, {
    signal: (to, signal) => p.sendHuddle({ type: 'huddle.signal', to, signal }),
    // Only while it is still this huddle's: a closed one says nothing more.
    changed: () => {
      if (p.resources.current.mesh === mesh) p.setMedia(mesh.media());
    },
  });
  p.resources.current.mesh = mesh;
  p.resources.current.meters = new LevelMeters();
  for (const person of othersIn(message.people, message.you)) mesh.call(person.peerId);
  const next: HuddleSession = { ...current, phase: 'in', you: message.you, people: message.people };
  p.setSession(next);
  p.setKnown((known) => withPeople(known, p.workspaceId, message.place, message.people));
}

function refused(
  p: MessageParts,
  reason: Extract<HuddleServerMessage, { type: 'huddle.refused' }>['reason'],
) {
  const current = p.sessionRef.current;
  if (!current) return;
  if (current.phase !== 'in') return p.end(reason);
  if (reason === 'sharing_taken') {
    p.resources.current.mesh?.stopScreen();
    const next = { ...current, sharing: false };
    p.setSession(next);
  }
  p.setProblem(reason);
}

/** The speaking marks: every voice's level, read a few times a second while in. */
function useMeters(
  on: boolean,
  resources: { current: Resources },
  media: ReadonlyMap<string, RemoteMedia>,
  setLevels: (update: (levels: Record<string, number>) => Record<string, number>) => void,
) {
  useEffect(() => {
    const meters = resources.current.meters;
    if (!on || !meters) return;
    const voices = new Map<string, MediaStream | null>([[YOU, resources.current.stream]]);
    for (const [id, remote] of media) voices.set(id, remote.audio);
    meters.watch(voices);
  }, [on, media, resources]);

  useEffect(() => {
    if (!on) return;
    const timer = setInterval(() => {
      const meters = resources.current.meters;
      if (!meters || document.visibilityState !== 'visible') return;
      const read = meters.read();
      setLevels((before) => (sameLevels(before, read) ? before : read));
    }, METER_EVERY_MS);
    return () => clearInterval(timer);
  }, [on, resources, setLevels]);
}

/** The microphones there are to choose from, once the browser has been allowed one. */
function useDevices(on: boolean, setDevices: (devices: MediaDeviceInfo[]) => void) {
  useEffect(() => {
    if (!on || !navigator.mediaDevices?.enumerateDevices) return;
    const read = () => {
      navigator.mediaDevices
        .enumerateDevices()
        .then((all) => setDevices(all.filter((device) => device.kind === 'audioinput')))
        .catch(() => setDevices([]));
    };
    read();
    navigator.mediaDevices.addEventListener('devicechange', read);
    return () => navigator.mediaDevices.removeEventListener('devicechange', read);
  }, [on, setDevices]);
}

/** Muted, holding Space talks; letting go mutes again. Never while typing. */
function usePushToTalk(
  session: HuddleSession | null,
  resources: { current: Resources },
  setSession: (session: HuddleSession | null) => void,
) {
  const active = session?.phase === 'in' && session.muted;
  const latest = useRef(session);
  latest.current = session;
  useEffect(() => {
    if (!active) return;
    const hold = (talking: boolean) => {
      const mic = micOf(resources.current);
      const current = latest.current;
      if (!mic || !current || current.talking === talking) return;
      mic.enabled = talking;
      setSession({ ...current, talking });
    };
    const down = (event: KeyboardEvent) => {
      if (event.repeat) {
        if (latest.current?.talking) event.preventDefault();
        return;
      }
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (
        !isPushToTalk(
          event.key,
          target && {
            tagName: target.tagName,
            isContentEditable: target.isContentEditable,
            role: target.getAttribute('role'),
          },
          event,
        )
      )
        return;
      event.preventDefault();
      hold(true);
    };
    const up = (event: KeyboardEvent) => {
      if (event.key === PUSH_TO_TALK_KEY) hold(false);
    };
    const letGo = () => hold(false);
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', letGo);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', letGo);
      letGo();
    };
  }, [active, resources, setSession]);
}
