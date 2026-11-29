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

        const grouped = new Map<
          string,
          { roomTitle: string; names: string[] }
        >();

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

      channel
        .on('presence', { event: 'sync' }, syncLobby)
        .subscribe();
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

  const roomChannelRef = useRef<RealtimeChannel | null>(null);
  const lobbyChannelRef = useRef<RealtimeChannel | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const cameraTrackRef = useRef<MediaStreamTrack | null>(null);
  const peerConnectionsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const pendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const makingOfferRef = useRef<Set<string>>(new Set());
  const transcriptRef = useRef<MeetingTranscriptEntry[]>([]);
  const sharedNotesRef = useRef('');
  const roomTitleRef = useRef('');

  transcriptRef.current = transcript;
  sharedNotesRef.current = sharedNotes;
  roomTitleRef.current = roomTitle;

  const cleanupAllPeersAndMedia = useCallback(() => {
    for (const pc of peerConnectionsRef.current.values()) {
      try {
        pc.close();
      } catch {
        // Ignore
      }
    }
    peerConnectionsRef.current.clear();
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

  const ensurePeerConnection = useCallback(
    (remotePeerId: string, shouldCreateOffer: boolean) => {
      const existing = peerConnectionsRef.current.get(remotePeerId);
      if (existing) return existing;
      if (typeof RTCPeerConnection === 'undefined') return null;

      const pc = new RTCPeerConnection(RTC_CONFIG);
      peerConnectionsRef.current.set(remotePeerId, pc);

      if (localStreamRef.current) {
        for (const track of localStreamRef.current.getTracks()) {
          pc.addTrack(track, localStreamRef.current);
        }
      }

      pc.ontrack = (event) => {
        const stream = event.streams?.[0] ?? new MediaStream([event.track]);
        setRemoteStreams((prev) => ({ ...prev, [remotePeerId]: stream }));
      };

      pc.onicecandidate = (event) => {
        if (event.candidate && roomChannelRef.current) {
          void roomChannelRef.current.send({
            type: 'broadcast',
            event: 'webrtc-signal',
            payload: {
              fromPeerId: myPeerId,
              toPeerId: remotePeerId,
              kind: 'ice',
              candidate: event.candidate.toJSON(),
            } satisfies SignalPayload,
          });
        }
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          setRemoteStreams((prev) => {
            const copy = { ...prev };
            delete copy[remotePeerId];
            return copy;
          });
        }
      };

      if (shouldCreateOffer) {
        void (async () => {
          try {
            makingOfferRef.current.add(remotePeerId);
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            if (roomChannelRef.current && pc.localDescription) {
              await roomChannelRef.current.send({
                type: 'broadcast',
                event: 'webrtc-signal',
                payload: {
                  fromPeerId: myPeerId,
                  toPeerId: remotePeerId,
                  kind: 'offer',
                  sdp: pc.localDescription,
                } satisfies SignalPayload,
              });
            }
          } catch {
            // Ignore transient negotiation errors
          } finally {
            makingOfferRef.current.delete(remotePeerId);
          }
        })();
      }

      return pc;
    },
    [myPeerId],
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
              width: { ideal: 1280 },
              height: { ideal: 720 },
              facingMode: 'user',
            }
          : false,
      });
      cameraTrackRef.current = stream.getVideoTracks()[0] ?? null;
      return stream;
    } catch {
      if (withVideo) {
        // Fallback to audio-only if device has no webcam
        try {
          const audioOnly = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
          setVideoEnabled(false);
          setMediaError('No se detectó cámara disponible; conectado en modo voz + transcripción.');
          return audioOnly;
        } catch {
          setVideoEnabled(false);
          setAudioEnabled(false);
          setMediaError(
            'Permiso de cámara/micrófono no concedido. Puedes seguir en la sala usando notas compartidas e intervenciones.',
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

      setRoomSlug(input.slug);
      setRoomTitle(input.title);
      setStartedAt(Date.now());
      setInCall(true);

      if (!isSupabaseConfigured()) return;

      const supabase = getSupabaseClient();

      // 1. Register presence in organization-wide lobby so teammates see the active room immediately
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
        config: { presence: { key: myPeerId } },
      });
      roomChannelRef.current = roomChannel;

      roomChannel
        .on('presence', { event: 'sync' }, () => {
          const state = roomChannel.presenceState<RoomParticipant>();
          const currentPeers: RoomParticipant[] = [];
          const activeRemoteIds = new Set<string>();

          for (const presences of Object.values(state)) {
            const p = presences[0];
            if (!p) continue;
            currentPeers.push(p);
            if (p.peerId !== myPeerId) {
              activeRemoteIds.add(p.peerId);
              // Deterministic glare-free offerer: smaller peerId initiates
              const isInitiator = myPeerId < p.peerId;
              ensurePeerConnection(p.peerId, isInitiator);
            }
          }

          // Clean up peers who left
          for (const [remoteId, pc] of peerConnectionsRef.current.entries()) {
            if (!activeRemoteIds.has(remoteId)) {
              pc.close();
              peerConnectionsRef.current.delete(remoteId);
              setRemoteStreams((prev) => {
                const next = { ...prev };
                delete next[remoteId];
                return next;
              });
            }
          }

          setParticipants(currentPeers);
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
                if (offerCollision && !polite) return;

                await pc.setRemoteDescription(new RTCSessionDescription(sig.sdp));
                const queued = pendingIceRef.current.get(sig.fromPeerId) ?? [];
                for (const cand of queued) {
                  await pc.addIceCandidate(new RTCIceCandidate(cand));
                }
                pendingIceRef.current.delete(sig.fromPeerId);

                const answer = await pc.createAnswer();
                await pc.setLocalDescription(answer);
                if (pc.localDescription) {
                  await roomChannel.send({
                    type: 'broadcast',
                    event: 'webrtc-signal',
                    payload: {
                      fromPeerId: myPeerId,
                      toPeerId: sig.fromPeerId,
                      kind: 'answer',
                      sdp: pc.localDescription,
                    } satisfies SignalPayload,
                  });
                }
              } else if (sig.kind === 'answer' && sig.sdp) {
                await pc.setRemoteDescription(new RTCSessionDescription(sig.sdp));
                const queued = pendingIceRef.current.get(sig.fromPeerId) ?? [];
                for (const cand of queued) {
                  await pc.addIceCandidate(new RTCIceCandidate(cand));
                }
                pendingIceRef.current.delete(sig.fromPeerId);
              } else if (sig.kind === 'ice' && sig.candidate) {
                if (pc.remoteDescription) {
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
            void roomChannel.send({
              type: 'broadcast',
              event: 'state-sync',
              payload: {
                transcript: transcriptRef.current,
                notes: sharedNotesRef.current,
                roomTitle: roomTitleRef.current,
              },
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
            void roomChannel.track({
              peerId: myPeerId,
              userId,
              fullName,
              roleLabel,
              audioEnabled: Boolean(stream?.getAudioTracks()[0]?.enabled ?? false),
              videoEnabled: Boolean(stream?.getVideoTracks()[0]?.enabled ?? false),
              isScreenSharing: false,
            } satisfies RoomParticipant);

            void roomChannel.send({
              type: 'broadcast',
              event: 'request-sync',
              payload: { peerId: myPeerId },
            });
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
      userId,
    ],
  );

  const syncMyPresenceFlags = useCallback(
    (nextAudio: boolean, nextVideo: boolean, nextScreen: boolean) => {
      if (!roomChannelRef.current) return;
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
    const next = !audioEnabled;
    for (const track of stream.getAudioTracks()) {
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
      if (roomChannelRef.current) {
        void roomChannelRef.current.send({
          type: 'broadcast',
          event: 'transcript-entry',
          payload: entry,
        });
      }
    },
    [fullName, myPeerId],
  );

  const updateSharedNotes = useCallback(
    (notes: string) => {
      setSharedNotes(notes);
      if (roomChannelRef.current) {
        void roomChannelRef.current.send({
          type: 'broadcast',
          event: 'shared-notes',
          payload: { notes, fromPeerId: myPeerId },
        });
      }
    },
    [myPeerId],
  );

  const leaveRoom = useCallback(() => {
    cleanupAllPeersAndMedia();
    setInCall(false);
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
    joinRoom,
    leaveRoom,
    toggleAudio,
    toggleVideo,
    toggleScreenShare,
    appendTranscriptLine,
    updateSharedNotes,
  };
}
