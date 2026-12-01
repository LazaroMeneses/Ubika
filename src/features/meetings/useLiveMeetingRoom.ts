import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { getSupabaseClient, isSupabaseConfigured } from '@/integrations/supabase/client';

export interface ActiveOrgRoomSummary {
  roomSlug: string;
  roomTitle: string;
  participantCount: number;
  hostName: string;
  participants: string[];
}

export interface RoomParticipant {
  peerId: string;
  userId: string;
  fullName: string;
  roleLabel: string;
  audioEnabled: boolean;
  videoEnabled: boolean;
  isScreenSharing: boolean;
}

export interface MeetingTranscriptEntry {
  id: string;
  peerId: string;
  speakerName: string;
  text: string;
  createdAt: string;
}

export interface KnockRequest {
  peerId: string;
  fullName: string;
  roleLabel: string;
  isGuest: boolean;
  requestedAt: string;
}

export type KnockStatus = 'idle' | 'waiting' | 'admitted' | 'rejected';

interface SignalPayload {
  fromPeerId: string;
  toPeerId: string;
  kind: 'offer' | 'answer' | 'ice';
  sdp?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
  ],
};

function createTabPeerId(userId: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${userId}::${rand}`;
}

/**
 * Tracks active meeting rooms across the organization via Supabase Realtime Presence
 * so colleagues can see live rooms and join in 1 click without pasting links.
 */
export function useOrganizationMeetingLobby(organizationId: string | undefined) {
  const [activeRooms, setActiveRooms] = useState<ActiveOrgRoomSummary[]>([]);

  useEffect(() => {
    if (!organizationId || !isSupabaseConfigured()) {
      setActiveRooms([]);
      return;
    }

    let channel: RealtimeChannel | null = null;
    try {
      const supabase = getSupabaseClient();
      channel = supabase.channel(`ubika-lobby:${organizationId}`);

      const syncLobby = () => {
        if (!channel) return;
        const state = channel.presenceState<{
          roomSlug?: string;
          roomTitle?: string;
          fullName?: string;
        }>();

        const grouped = new Map<string, { roomTitle: string; names: string[] }>();

        for (const presences of Object.values(state)) {
          for (const p of presences) {
            if (!p.roomSlug) continue;
            const current = grouped.get(p.roomSlug) ?? {
              roomTitle: p.roomTitle || 'Sala ejecutiva',
              names: [],
            };
            if (p.fullName && !current.names.includes(p.fullName)) {
              current.names.push(p.fullName);
            }
            grouped.set(p.roomSlug, current);
          }
        }

        const list: ActiveOrgRoomSummary[] = Array.from(grouped.entries()).map(
          ([roomSlug, info]) => ({
            roomSlug,
            roomTitle: info.roomTitle,
            participantCount: Math.max(1, info.names.length),
            hostName: info.names[0] ?? 'Equipo',
            participants: info.names,
          }),
        );
        setActiveRooms(list);
      };

      channel.on('presence', { event: 'sync' }, syncLobby).subscribe();
    } catch {
      // Graceful no-op in mocked test environments
    }

    return () => {
      if (channel) {
        try {
          const supabase = getSupabaseClient();
          void supabase.removeChannel(channel);
        } catch {
          // Ignore cleanup errors
        }
      }
    };
  }, [organizationId]);

  return { activeRooms };
}

export interface UseLiveMeetingRoomInput {
  organizationId: string | undefined;
  userId: string;
  fullName: string;
  roleLabel: string;
}

export function useLiveMeetingRoom({
  organizationId,
  userId,
  fullName,
  roleLabel,
}: UseLiveMeetingRoomInput) {
  const myPeerId = useMemo(() => createTabPeerId(userId), [userId]);

  const [inCall, setInCall] = useState(false);
  const [roomSlug, setRoomSlug] = useState<string | null>(null);
  const [roomTitle, setRoomTitle] = useState('');
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [mediaError, setMediaError] = useState<string | null>(null);

  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [audioEnabled, setAudioEnabled] = useState(true);
  const [videoEnabled, setVideoEnabled] = useState(true);
  const [isScreenSharing, setIsScreenSharing] = useState(false);

  const [participants, setParticipants] = useState<RoomParticipant[]>([]);
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
  const [transcript, setTranscript] = useState<MeetingTranscriptEntry[]>([]);
  const [sharedNotes, setSharedNotes] = useState('');
  const [knockStatus, setKnockStatus] = useState<KnockStatus>('idle');
  const [knockRequests, setKnockRequests] = useState<KnockRequest[]>([]);

  const knockChannelRef = useRef<RealtimeChannel | null>(null);
  const knockRepeatRef = useRef<number | null>(null);

  const roomChannelRef = useRef<RealtimeChannel | null>(null);
  const lobbyChannelRef = useRef<RealtimeChannel | null>(null);
  const isSubscribedRef = useRef<boolean>(false);
  const localStreamRef = useRef<MediaStream | null>(null);
  const cameraTrackRef = useRef<MediaStreamTrack | null>(null);
  const peerConnectionsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const remoteTracksMapRef = useRef<Map<string, Map<string, MediaStreamTrack>>>(new Map());
  const pendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const makingOfferRef = useRef<Set<string>>(new Set());
  const transcriptRef = useRef<MeetingTranscriptEntry[]>([]);
  const sharedNotesRef = useRef('');
  const roomTitleRef = useRef('');

  transcriptRef.current = transcript;
  sharedNotesRef.current = sharedNotes;
  roomTitleRef.current = roomTitle;

  const sendRoomBroadcast = useCallback((event: string, payload: unknown) => {
    if (!roomChannelRef.current || !isSubscribedRef.current) return;
    void roomChannelRef.current.send({
      type: 'broadcast',
      event,
      payload,
    });
  }, []);

  const cleanupAllPeersAndMedia = useCallback(() => {
    isSubscribedRef.current = false;
    if (knockRepeatRef.current !== null) {
      window.clearInterval(knockRepeatRef.current);
      knockRepeatRef.current = null;
    }
    if (knockChannelRef.current && isSupabaseConfigured()) {
      try {
        const supabase = getSupabaseClient();
        void supabase.removeChannel(knockChannelRef.current);
      } catch {
        // Ignore
      }
      knockChannelRef.current = null;
    }
    setKnockRequests([]);

    for (const pc of peerConnectionsRef.current.values()) {
      try {
        pc.close();
      } catch {
        // Ignore
      }
    }
    peerConnectionsRef.current.clear();
    remoteTracksMapRef.current.clear();
    pendingIceRef.current.clear();
    makingOfferRef.current.clear();

    if (localStreamRef.current) {
      for (const track of localStreamRef.current.getTracks()) {
        try {
          track.stop();
        } catch {
          // Ignore
        }
      }
      localStreamRef.current = null;
    }
    cameraTrackRef.current = null;
    setLocalStream(null);
    setRemoteStreams({});
    setParticipants([]);
    setIsScreenSharing(false);

    if (roomChannelRef.current && isSupabaseConfigured()) {
      try {
        const supabase = getSupabaseClient();
        void supabase.removeChannel(roomChannelRef.current);
      } catch {
        // Ignore
      }
      roomChannelRef.current = null;
    }

    if (lobbyChannelRef.current && isSupabaseConfigured()) {
      try {
        const supabase = getSupabaseClient();
        void supabase.removeChannel(lobbyChannelRef.current);
      } catch {
        // Ignore
      }
      lobbyChannelRef.current = null;
    }
  }, []);

  const sendOfferToPeer = useCallback(
    async (remotePeerId: string, pc: RTCPeerConnection, iceRestart = false) => {
      if (!isSubscribedRef.current || makingOfferRef.current.has(remotePeerId)) return;
      if (pc.signalingState !== 'stable') return;

      try {
        makingOfferRef.current.add(remotePeerId);
        const offer = await pc.createOffer(iceRestart ? { iceRestart: true } : undefined);
        if (pc.signalingState !== 'stable') return;
        await pc.setLocalDescription(offer);
        if (pc.localDescription) {
          sendRoomBroadcast('webrtc-signal', {
            fromPeerId: myPeerId,
            toPeerId: remotePeerId,
            kind: 'offer',
            sdp: {
              type: pc.localDescription.type,
              sdp: pc.localDescription.sdp,
            },
          } satisfies SignalPayload);
        }
      } catch {
        // Ignore transient negotiation errors
      } finally {
        makingOfferRef.current.delete(remotePeerId);
      }
    },
    [myPeerId, sendRoomBroadcast],
  );

  const ensurePeerConnection = useCallback(
    (remotePeerId: string, shouldInitiateOffer: boolean) => {
      let pc = peerConnectionsRef.current.get(remotePeerId) ?? null;

      if (!pc) {
        if (typeof RTCPeerConnection === 'undefined') return null;
        pc = new RTCPeerConnection(RTC_CONFIG);
        peerConnectionsRef.current.set(remotePeerId, pc);

        const stream = localStreamRef.current;
        const audioTracks = stream?.getAudioTracks() ?? [];
        const videoTracks = stream?.getVideoTracks() ?? [];

        // Always guarantee BOTH audio & video m-lines in SDP so asymmetric cameras/mics still receive remote video!
        if (audioTracks.length > 0 && stream) {
          for (const t of audioTracks) {
            pc.addTrack(t, stream);
          }
        } else if (typeof pc.addTransceiver === 'function') {
          pc.addTransceiver('audio', { direction: 'recvonly' });
        }

        if (videoTracks.length > 0 && stream) {
          for (const t of videoTracks) {
            pc.addTrack(t, stream);
          }
        } else if (typeof pc.addTransceiver === 'function') {
          pc.addTransceiver('video', { direction: 'recvonly' });
        }

        const publishFreshRemoteStream = () => {
          const trackMap = remoteTracksMapRef.current.get(remotePeerId);
          if (!trackMap || trackMap.size === 0) return;
          // Create a brand-new MediaStream reference so React always re-renders when video arrives after audio
          const freshStream = new MediaStream(Array.from(trackMap.values()));
          setRemoteStreams((prev) => ({ ...prev, [remotePeerId]: freshStream }));
        };

        pc.ontrack = (event) => {
          let trackMap = remoteTracksMapRef.current.get(remotePeerId);
          if (!trackMap) {
            trackMap = new Map();
            remoteTracksMapRef.current.set(remotePeerId, trackMap);
          }
          trackMap.set(event.track.kind, event.track);
          publishFreshRemoteStream();

          // Re-publish when first keyframe unmutes the remote video track in Chromium/Android WebView
          event.track.onunmute = () => {
            publishFreshRemoteStream();
          };
        };

        pc.onicecandidate = (event) => {
          if (event.candidate) {
            sendRoomBroadcast('webrtc-signal', {
              fromPeerId: myPeerId,
              toPeerId: remotePeerId,
              kind: 'ice',
              candidate: event.candidate.toJSON(),
            } satisfies SignalPayload);
          }
        };

        pc.onconnectionstatechange = () => {
          if (pc && pc.connectionState === 'closed') {
            remoteTracksMapRef.current.delete(remotePeerId);
            setRemoteStreams((prev) => {
              const copy = { ...prev };
              delete copy[remotePeerId];
              return copy;
            });
          } else if (
            pc &&
            pc.connectionState === 'failed' &&
            myPeerId < remotePeerId
          ) {
            void sendOfferToPeer(remotePeerId, pc, true);
          }
        };
      }

      if (
        shouldInitiateOffer &&
        isSubscribedRef.current &&
        pc.connectionState !== 'connected' &&
        pc.connectionState !== 'connecting'
      ) {
        void sendOfferToPeer(remotePeerId, pc, false);
      }

      return pc;
    },
    [myPeerId, sendOfferToPeer, sendRoomBroadcast],
  );

  const acquireUserMedia = useCallback(async (withVideo: boolean): Promise<MediaStream | null> => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setMediaError(
        'Tu navegador actual bloquea cámara/micrófono. Aún puedes participar con transcripción y notas en vivo.',
      );
      return null;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
        },
        video: withVideo
          ? {
            width: { ideal: 960 },
            height: { ideal: 540 },
            facingMode: 'user',
          }
          : false,
      });
      cameraTrackRef.current = stream.getVideoTracks()[0] ?? null;
      return stream;
    } catch {
      if (withVideo) {
        // Fallback to audio-only if device has no webcam or camera is busy in another app
        try {
          const audioOnly = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
          setVideoEnabled(false);
          setMediaError(
            'Tu cámara está ocupada por otra ventana o no disponible; conectado en modo voz (sí verás el video de tus compañeros).',
          );
          return audioOnly;
        } catch {
          setVideoEnabled(false);
          setAudioEnabled(false);
          setMediaError(
            'Permiso de cámara/micrófono no concedido. Puedes seguir viendo la sala y usando notas e intervenciones.',
          );
          return null;
        }
      }
      return null;
    }
  }, []);

  const joinRoom = useCallback(
    async (input: { slug: string; title: string; startWithVideo?: boolean }) => {
      if (!organizationId) return;
      cleanupAllPeersAndMedia();
      setMediaError(null);
      setTranscript([]);
      setSharedNotes('');

      const wantVideo = input.startWithVideo ?? true;
      setAudioEnabled(true);
      setVideoEnabled(wantVideo);

      const stream = await acquireUserMedia(wantVideo);
      localStreamRef.current = stream;
      setLocalStream(stream);

      const hasLocalAudio = Boolean(stream && stream.getAudioTracks().length > 0);
      const hasLocalVideo = Boolean(stream && stream.getVideoTracks().length > 0);
      setAudioEnabled(hasLocalAudio);
      setVideoEnabled(hasLocalVideo);

      setRoomSlug(input.slug);
      setRoomTitle(input.title);
      setStartedAt(Date.now());
      setInCall(true);

      if (!isSupabaseConfigured()) return;

      const supabase = getSupabaseClient();

      // 1. Register presence in organization-wide lobby
      const lobbyChannel = supabase.channel(`ubika-lobby:${organizationId}`, {
        config: { presence: { key: myPeerId } },
      });
      lobbyChannelRef.current = lobbyChannel;
      lobbyChannel.subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          void lobbyChannel.track({
            roomSlug: input.slug,
            roomTitle: input.title,
            userId,
            fullName,
          });
        }
      });

      // 2. Connect to room channel for WebRTC signaling + live transcript + shared notes
      const roomChannel = supabase.channel(`ubika-room:${organizationId}:${input.slug}`, {
        config: {
          presence: { key: myPeerId },
          broadcast: { self: false, ack: false },
        },
      });
      roomChannelRef.current = roomChannel;

      const reconcilePresencePeers = () => {
        const state = roomChannel.presenceState<RoomParticipant>();
        const currentPeers: RoomParticipant[] = [];
        const activeRemoteIds = new Set<string>();

        for (const presences of Object.values(state)) {
          const p = presences[0];
          if (!p) continue;
          currentPeers.push(p);
          if (p.peerId !== myPeerId) {
            activeRemoteIds.add(p.peerId);
            if (isSubscribedRef.current) {
              const isInitiator = myPeerId < p.peerId;
              ensurePeerConnection(p.peerId, isInitiator);
            }
          }
        }

        // Clean up peers who left
        for (const [remoteId, pc] of peerConnectionsRef.current.entries()) {
          if (!activeRemoteIds.has(remoteId)) {
            pc.close();
            peerConnectionsRef.current.delete(remoteId);
            remoteTracksMapRef.current.delete(remoteId);
            setRemoteStreams((prev) => {
              const next = { ...prev };
              delete next[remoteId];
              return next;
            });
          }
        }

        setParticipants(currentPeers);
      };

      roomChannel
        .on('presence', { event: 'sync' }, reconcilePresencePeers)
        .on('broadcast', { event: 'peer-hello' }, ({ payload }) => {
          const remotePeerId = (payload as { peerId?: string })?.peerId;
          if (!remotePeerId || remotePeerId === myPeerId || !isSubscribedRef.current) return;
          const isInitiator = myPeerId < remotePeerId;
          const pc = ensurePeerConnection(remotePeerId, isInitiator);
          // If the other side is the initiator, reply with our own hello once so they definitely send an offer
          if (!isInitiator && pc && pc.connectionState === 'new') {
            sendRoomBroadcast('peer-hello-ack', { peerId: myPeerId, toPeerId: remotePeerId });
          }
        })
        .on('broadcast', { event: 'peer-hello-ack' }, ({ payload }) => {
          const data = payload as { peerId?: string; toPeerId?: string };
          if (!data?.peerId || data.toPeerId !== myPeerId || !isSubscribedRef.current) return;
          if (myPeerId < data.peerId) {
            const pc = ensurePeerConnection(data.peerId, false);
            if (pc && pc.connectionState !== 'connected' && pc.connectionState !== 'connecting') {
              void sendOfferToPeer(data.peerId, pc, false);
            }
          }
        })
        .on('broadcast', { event: 'webrtc-signal' }, ({ payload }) => {
          const sig = payload as SignalPayload;
          if (!sig || sig.toPeerId !== myPeerId) return;

          void (async () => {
            const pc = ensurePeerConnection(sig.fromPeerId, false);
            if (!pc) return;

            try {
              if (sig.kind === 'offer' && sig.sdp) {
                const polite = myPeerId > sig.fromPeerId;
                const offerCollision =
                  makingOfferRef.current.has(sig.fromPeerId) || pc.signalingState !== 'stable';
                if (offerCollision) {
                  if (!polite) return;
                  await pc.setLocalDescription({ type: 'rollback' });
                }

                await pc.setRemoteDescription(new RTCSessionDescription(sig.sdp));
                const queued = pendingIceRef.current.get(sig.fromPeerId) ?? [];
                for (const cand of queued) {
                  await pc.addIceCandidate(new RTCIceCandidate(cand));
                }
                pendingIceRef.current.delete(sig.fromPeerId);

                const answer = await pc.createAnswer();
                await pc.setLocalDescription(answer);
                if (pc.localDescription) {
                  sendRoomBroadcast('webrtc-signal', {
                    fromPeerId: myPeerId,
                    toPeerId: sig.fromPeerId,
                    kind: 'answer',
                    sdp: {
                      type: pc.localDescription.type,
                      sdp: pc.localDescription.sdp,
                    },
                  } satisfies SignalPayload);
                }
              } else if (sig.kind === 'answer' && sig.sdp) {
                if (pc.signalingState === 'have-local-offer') {
                  await pc.setRemoteDescription(new RTCSessionDescription(sig.sdp));
                  const queued = pendingIceRef.current.get(sig.fromPeerId) ?? [];
                  for (const cand of queued) {
                    await pc.addIceCandidate(new RTCIceCandidate(cand));
                  }
                  pendingIceRef.current.delete(sig.fromPeerId);
                }
              } else if (sig.kind === 'ice' && sig.candidate) {
                if (pc.remoteDescription && pc.remoteDescription.type) {
                  await pc.addIceCandidate(new RTCIceCandidate(sig.candidate));
                } else {
                  const list = pendingIceRef.current.get(sig.fromPeerId) ?? [];
                  list.push(sig.candidate);
                  pendingIceRef.current.set(sig.fromPeerId, list);
                }
              }
            } catch {
              // Ignore out-of-order signaling frames
            }
          })();
        })
        .on('broadcast', { event: 'knock-request' }, ({ payload }) => {
          const req = payload as KnockRequest;
          if (!req?.peerId || req.peerId === myPeerId) return;
          setKnockRequests((prev) =>
            prev.some((item) => item.peerId === req.peerId) ? prev : [...prev, req],
          );
        })
        .on('broadcast', { event: 'transcript-entry' }, ({ payload }) => {
          const entry = payload as MeetingTranscriptEntry;
          if (!entry?.id) return;
          setTranscript((prev) =>
            prev.some((item) => item.id === entry.id) ? prev : [...prev, entry],
          );
        })
        .on('broadcast', { event: 'shared-notes' }, ({ payload }) => {
          const data = payload as { notes?: string; fromPeerId?: string };
          if (data.fromPeerId === myPeerId || typeof data.notes !== 'string') return;
          setSharedNotes(data.notes);
        })
        .on('broadcast', { event: 'request-sync' }, () => {
          if (transcriptRef.current.length > 0 || sharedNotesRef.current.trim()) {
            sendRoomBroadcast('state-sync', {
              transcript: transcriptRef.current,
              notes: sharedNotesRef.current,
              roomTitle: roomTitleRef.current,
            });
          }
        })
        .on('broadcast', { event: 'state-sync' }, ({ payload }) => {
          const data = payload as {
            transcript?: MeetingTranscriptEntry[];
            notes?: string;
            roomTitle?: string;
          };
          if (Array.isArray(data.transcript) && data.transcript.length > 0) {
            setTranscript((prev) => {
              const map = new Map(prev.map((item) => [item.id, item]));
              for (const item of data.transcript ?? []) {
                map.set(item.id, item);
              }
              return Array.from(map.values()).sort((a, b) =>
                a.createdAt.localeCompare(b.createdAt),
              );
            });
          }
          if (typeof data.notes === 'string' && !sharedNotesRef.current.trim()) {
            setSharedNotes(data.notes);
          }
          if (data.roomTitle) {
            setRoomTitle(data.roomTitle);
          }
        })
        .subscribe((status) => {
          if (status === 'SUBSCRIBED') {
            isSubscribedRef.current = true;
            void roomChannel.track({
              peerId: myPeerId,
              userId,
              fullName,
              roleLabel,
              audioEnabled: hasLocalAudio,
              videoEnabled: hasLocalVideo,
              isScreenSharing: false,
            } satisfies RoomParticipant);

            reconcilePresencePeers();
            sendRoomBroadcast('peer-hello', { peerId: myPeerId });
            sendRoomBroadcast('request-sync', { peerId: myPeerId });

            // Follow-up handshake pulse 1.4s later to catch simultaneous room joiners
            window.setTimeout(() => {
              if (isSubscribedRef.current && roomChannelRef.current === roomChannel) {
                reconcilePresencePeers();
                sendRoomBroadcast('peer-hello', { peerId: myPeerId });
              }
            }, 1400);
          }
        });
    },
    [
      acquireUserMedia,
      cleanupAllPeersAndMedia,
      ensurePeerConnection,
      fullName,
      myPeerId,
      organizationId,
      roleLabel,
      sendOfferToPeer,
      sendRoomBroadcast,
      userId,
    ],
  );

  // Self-healing watchdog: if a peer stays unconnected after 4.5s, trigger a fresh offer
  useEffect(() => {
    if (!inCall) return;
    const timer = window.setInterval(() => {
      if (!isSubscribedRef.current) return;
      for (const p of participants) {
        if (p.peerId === myPeerId) continue;
        if (myPeerId < p.peerId) {
          const pc = ensurePeerConnection(p.peerId, false);
          if (
            pc &&
            (pc.connectionState === 'new' ||
              pc.connectionState === 'disconnected' ||
              pc.connectionState === 'failed')
          ) {
            void sendOfferToPeer(p.peerId, pc, pc.connectionState !== 'new');
          }
        }
      }
    }, 4500);
    return () => window.clearInterval(timer);
  }, [ensurePeerConnection, inCall, myPeerId, participants, sendOfferToPeer]);

  const syncMyPresenceFlags = useCallback(
    (nextAudio: boolean, nextVideo: boolean, nextScreen: boolean) => {
      if (!roomChannelRef.current || !isSubscribedRef.current) return;
      void roomChannelRef.current.track({
        peerId: myPeerId,
        userId,
        fullName,
        roleLabel,
        audioEnabled: nextAudio,
        videoEnabled: nextVideo,
        isScreenSharing: nextScreen,
      } satisfies RoomParticipant);
    },
    [fullName, myPeerId, roleLabel, userId],
  );

  const toggleAudio = useCallback(() => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const audioTracks = stream.getAudioTracks();
    if (audioTracks.length === 0) return;
    const next = !audioEnabled;
    for (const track of audioTracks) {
      track.enabled = next;
    }
    setAudioEnabled(next);
    syncMyPresenceFlags(next, videoEnabled, isScreenSharing);
  }, [audioEnabled, isScreenSharing, syncMyPresenceFlags, videoEnabled]);

  const toggleVideo = useCallback(() => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const videoTracks = stream.getVideoTracks();
    if (videoTracks.length === 0) return;
    const next = !videoEnabled;
    for (const track of videoTracks) {
      track.enabled = next;
    }
    setVideoEnabled(next);
    syncMyPresenceFlags(audioEnabled, next, isScreenSharing);
  }, [audioEnabled, isScreenSharing, syncMyPresenceFlags, videoEnabled]);

  const toggleScreenShare = useCallback(async () => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getDisplayMedia) return;

    if (isScreenSharing) {
      const camTrack = cameraTrackRef.current;
      if (camTrack && localStreamRef.current) {
        for (const pc of peerConnectionsRef.current.values()) {
          const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
          if (sender) await sender.replaceTrack(camTrack);
        }
        const audioTracks = localStreamRef.current.getAudioTracks();
        const restored = new MediaStream([...audioTracks, camTrack]);
        localStreamRef.current = restored;
        setLocalStream(restored);
      }
      setIsScreenSharing(false);
      syncMyPresenceFlags(audioEnabled, videoEnabled, false);
      return;
    }

    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      const screenTrack = displayStream.getVideoTracks()[0];
      if (!screenTrack) return;

      for (const pc of peerConnectionsRef.current.values()) {
        const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
        if (sender) await sender.replaceTrack(screenTrack);
      }

      const audioTracks = localStreamRef.current?.getAudioTracks() ?? [];
      const combined = new MediaStream([...audioTracks, screenTrack]);
      localStreamRef.current = combined;
      setLocalStream(combined);
      setIsScreenSharing(true);
      syncMyPresenceFlags(audioEnabled, true, true);

      screenTrack.onended = () => {
        setIsScreenSharing(false);
        const camTrack = cameraTrackRef.current;
        if (camTrack) {
          for (const pc of peerConnectionsRef.current.values()) {
            const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
            if (sender) void sender.replaceTrack(camTrack);
          }
          const restored = new MediaStream([
            ...(localStreamRef.current?.getAudioTracks() ?? []),
            camTrack,
          ]);
          localStreamRef.current = restored;
          setLocalStream(restored);
        }
        syncMyPresenceFlags(audioEnabled, videoEnabled, false);
      };
    } catch {
      // User cancelled screen share picker
    }
  }, [audioEnabled, isScreenSharing, syncMyPresenceFlags, videoEnabled]);

  const appendTranscriptLine = useCallback(
    (text: string) => {
      const clean = text.trim();
      if (!clean) return;
      const entry: MeetingTranscriptEntry = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        peerId: myPeerId,
        speakerName: fullName,
        text: clean,
        createdAt: new Date().toISOString(),
      };
      setTranscript((prev) => [...prev, entry]);
      sendRoomBroadcast('transcript-entry', entry);
    },
    [fullName, myPeerId, sendRoomBroadcast],
  );

  const updateSharedNotes = useCallback(
    (notes: string) => {
      setSharedNotes(notes);
      sendRoomBroadcast('shared-notes', { notes, fromPeerId: myPeerId });
    },
    [myPeerId, sendRoomBroadcast],
  );

  const admitParticipant = useCallback(
    (peerId: string) => {
      sendRoomBroadcast('knock-decision', { toPeerId: peerId, decision: 'admitted' });
      setKnockRequests((prev) => prev.filter((r) => r.peerId !== peerId));
    },
    [sendRoomBroadcast],
  );

  const rejectParticipant = useCallback(
    (peerId: string) => {
      sendRoomBroadcast('knock-decision', { toPeerId: peerId, decision: 'rejected' });
      setKnockRequests((prev) => prev.filter((r) => r.peerId !== peerId));
    },
    [sendRoomBroadcast],
  );

  const cancelKnock = useCallback(() => {
    cleanupAllPeersAndMedia();
    setKnockStatus('idle');
  }, [cleanupAllPeersAndMedia]);

  const requestJoinRoom = useCallback(
    (input: {
      slug: string;
      title: string;
      startWithVideo?: boolean;
      guestName?: string;
      isGuest?: boolean;
    }) => {
      if (!organizationId) return;
      cleanupAllPeersAndMedia();
      setRoomSlug(input.slug);
      setRoomTitle(input.title);
      setKnockStatus('waiting');

      if (!isSupabaseConfigured()) {
        setKnockStatus('admitted');
        void joinRoom({ slug: input.slug, title: input.title, startWithVideo: input.startWithVideo });
        return;
      }

      const supabase = getSupabaseClient();
      const channel = supabase.channel(`ubika-room:${organizationId}:${input.slug}`, {
        config: { broadcast: { self: false, ack: false } },
      });
      knockChannelRef.current = channel;

      const sendKnock = () => {
        void channel.send({
          type: 'broadcast',
          event: 'knock-request',
          payload: {
            peerId: myPeerId,
            fullName: input.guestName?.trim() || fullName,
            roleLabel: input.isGuest ? 'Invitado externo' : roleLabel,
            isGuest: Boolean(input.isGuest),
            requestedAt: new Date().toISOString(),
          } satisfies KnockRequest,
        });
      };

      channel
        .on('broadcast', { event: 'knock-decision' }, ({ payload }) => {
          const data = payload as { toPeerId?: string; decision?: 'admitted' | 'rejected' };
          if (!data || data.toPeerId !== myPeerId) return;

          if (knockRepeatRef.current !== null) {
            window.clearInterval(knockRepeatRef.current);
            knockRepeatRef.current = null;
          }
          void supabase.removeChannel(channel);
          knockChannelRef.current = null;

          if (data.decision === 'admitted') {
            setKnockStatus('admitted');
            void joinRoom({
              slug: input.slug,
              title: input.title,
              startWithVideo: input.startWithVideo,
            });
          } else {
            setKnockStatus('rejected');
          }
        })
        .subscribe((status) => {
          if (status === 'SUBSCRIBED') {
            sendKnock();
            knockRepeatRef.current = window.setInterval(sendKnock, 3000);
          }
        });
    },
    [cleanupAllPeersAndMedia, fullName, joinRoom, myPeerId, organizationId, roleLabel],
  );

  const leaveRoom = useCallback(() => {
    cleanupAllPeersAndMedia();
    setInCall(false);
    setKnockStatus('idle');
  }, [cleanupAllPeersAndMedia]);

  useEffect(() => {
    return () => {
      cleanupAllPeersAndMedia();
    };
  }, [cleanupAllPeersAndMedia]);

  return {
    myPeerId,
    inCall,
    roomSlug,
    roomTitle,
    startedAt,
    mediaError,
    localStream,
    remoteStreams,
    participants,
    audioEnabled,
    videoEnabled,
    isScreenSharing,
    transcript,
    sharedNotes,
    knockStatus,
    knockRequests,
    joinRoom,
    requestJoinRoom,
    cancelKnock,
    admitParticipant,
    rejectParticipant,
    leaveRoom,
    toggleAudio,
    toggleVideo,
    toggleScreenShare,
    appendTranscriptLine,
    updateSharedNotes,
  };
}
