import { useEffect, useMemo, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { useQueryClient } from '@tanstack/react-query';
import {
  BookOpenCheck,
  Captions,
  Check,
  CheckCircle2,
  Copy,
  FileText,
  FolderKanban,
  GitCommitHorizontal,
  Mic,
  MicOff,
  MonitorUp,
  Network,
  PhoneOff,
  Radio,
  Send,
  Sparkles,
  Users,
  Video,
  VideoOff,
  Wand2,
} from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Alert } from '@/components/ui/Alert';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { useAuth } from '@/features/authentication/auth-context';
import {
  useLiveMeetingRoom,
  useOrganizationMeetingLobby,
} from '@/features/meetings/useLiveMeetingRoom';
import { useOrganizationDocuments } from '@/features/memory/hooks';
import { useVoiceDictation } from '@/hooks/useVoiceDictation';
import { aiService, type ExtractedMeetingIntelligence } from '@/services/ai.service';
import { decisionService } from '@/services/decision.service';
import { documentService } from '@/services/document.service';
import { processService } from '@/services/process.service';
import { projectService } from '@/services/project.service';
import { cn } from '@/utils/cn';
import { appEnv } from '@/utils/env';
import { toAppError } from '@/utils/errors';
import {
  canWriteWorkspaceContent,
  formatRelativeTime,
  ROLE_LABELS,
} from '@/utils/format';

/**
 * Resolves the public production URL when sharing a meeting link so Capacitor Android
 * (`https://localhost`) and local dev (`http://localhost:5173`) never leak `localhost` links.
 */
export function buildPublicMeetingShareUrl(
  roomSlug: string,
  roomTitle: string,
  currentLocation?: { protocol: string; hostname: string; origin: string },
): string {
  const fallbackBase = (appEnv.appUrl || 'https://ubika-nine.vercel.app').replace(/\/+$/, '');
  const loc =
    currentLocation ??
    (typeof window !== 'undefined' ? window.location : undefined);

  let baseOrigin = fallbackBase;
  if (loc) {
    const isLocalOrNative =
      Capacitor.isNativePlatform() ||
      loc.protocol === 'capacitor:' ||
      loc.hostname === 'localhost' ||
      loc.hostname === '127.0.0.1';
    baseOrigin = isLocalOrNative ? fallbackBase : loc.origin.replace(/\/+$/, '');
  }

  return `${baseOrigin}/meetings?room=${encodeURIComponent(roomSlug)}&title=${encodeURIComponent(roomTitle)}`;
}

export function parseMeetingRoomInput(raw: string): { slug: string; title?: string } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  try {
    if (trimmed.includes('room=')) {
      const url = new URL(trimmed.startsWith('http') ? trimmed : `https://ubika.local/${trimmed.replace(/^\/+/, '')}`);
      const slug = url.searchParams.get('room')?.trim();
      const title = url.searchParams.get('title')?.trim() || undefined;
      if (slug) return { slug, title };
    }
  } catch {
    // Fallback to raw room code
  }

  const cleanSlug = trimmed
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleanSlug.length >= 3 ? { slug: cleanSlug } : null;
}

function createRoomSlug(title: string): string {
  const clean = title
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 28);
  const short = Math.random().toString(36).slice(2, 6);
  return `${clean || 'sala'}-${short}`;
}

function slugifyFileName(title: string): string {
  const base = title
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return `${base || 'acta-reunion'}.md`;
}

function formatDuration(startedAt: number | null, nowMs: number): string {
  if (!startedAt) return '00:00';
  const sec = Math.max(0, Math.floor((nowMs - startedAt) / 1000));
  const mm = String(Math.floor(sec / 60)).padStart(2, '0');
  const ss = String(sec % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

function getInitials(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('') || 'UB'
  );
}

function MediaStreamVideo({
  stream,
  mirror = false,
}: {
  stream: MediaStream | null;
  muted?: boolean;
  mirror?: boolean;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const el = videoRef.current;
    if (!el || !stream) return;
    const videoOnlyStream = new MediaStream(stream.getVideoTracks());
    el.srcObject = videoOnlyStream;
    void el.play().catch(() => {
      // Autoplay handled via muted video element
    });
  }, [stream]);

  if (!stream || stream.getVideoTracks().length === 0) return null;

  return (
    <video
      ref={videoRef}
      autoPlay
      playsInline
      muted
      onLoadedMetadata={(e) => {
        void e.currentTarget.play().catch(() => { });
      }}
      className={cn(
        'h-full w-full object-cover',
        mirror && '-scale-x-100',
      )}
    />
  );
}

function RemoteParticipantAudio({ stream }: { stream: MediaStream | null }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    const el = audioRef.current;
    if (!el || !stream) return;
    const audioTracks = stream.getAudioTracks();
    if (audioTracks.length === 0) return;
    el.srcObject = new MediaStream(audioTracks);
    void el.play().catch(() => { });
  }, [stream]);

  if (!stream || stream.getAudioTracks().length === 0) return null;

  return <audio ref={audioRef} autoPlay playsInline className="hidden" />;
}

export function MeetingsPage() {
  const { user, profile, activeOrganization, activeRole } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();

  const canWrite = canWriteWorkspaceContent(activeRole);
  const fullName = profile?.fullName?.trim() || user?.email || 'Miembro';
  const roleLabel = activeRole ? ROLE_LABELS[activeRole] : 'Miembro';

  const { activeRooms } = useOrganizationMeetingLobby(activeOrganization?.id);
  const documentsQuery = useOrganizationDocuments(activeOrganization?.id);

  const room = useLiveMeetingRoom({
    organizationId: activeOrganization?.id,
    userId: user?.id ?? 'anon',
    fullName,
    roleLabel,
  });

  const [newTitle, setNewTitle] = useState('Comité Estratégico Semanal');
  const [joinLinkInput, setJoinLinkInput] = useState('');
  const [startWithVideo, setStartWithVideo] = useState(true);
  const [captionsEnabled, setCaptionsEnabled] = useState(true);
  const [sideTab, setSideTab] = useState<'transcript' | 'notes'>('transcript');
  const [manualLine, setManualLine] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Post-call AI summary state
  const [isSummarizing, setIsSummarizing] = useState(false);
  const [isPersisting, setIsPersisting] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [savedBanner, setSavedBanner] = useState<string | null>(null);
  const [extractedSummary, setExtractedSummary] =
    useState<ExtractedMeetingIntelligence | null>(null);
  const [selectedDecisions, setSelectedDecisions] = useState<Record<number, boolean>>({});
  const [selectedProjects, setSelectedProjects] = useState<Record<number, boolean>>({});
  const [selectedProcesses, setSelectedProcesses] = useState<Record<number, boolean>>({});

  // Live speaker-attributed dictation while inside call (with autoRestart on silence)
  const shouldTranscribe = room.inCall && captionsEnabled && room.audioEnabled;
  const voice = useVoiceDictation({
    autoRestart: shouldTranscribe,
    onFinalTranscript: (spoken) => {
      if (room.inCall && captionsEnabled) {
        room.appendTranscriptLine(spoken);
      }
    },
  });

  // Sync voice recognition automatically when entering/leaving call or toggling captions/mic
  useEffect(() => {
    if (shouldTranscribe && voice.isSupported) {
      voice.startListening();
    } else {
      voice.stopListening();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shouldTranscribe, voice.isSupported]);

  // Live timer tick during active call
  useEffect(() => {
    if (!room.inCall) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [room.inCall]);

  // Auto-join if colleague opened `?room=slug&title=...`
  const autoJoinedSlugRef = useRef<string | null>(null);
  useEffect(() => {
    const requestedSlug = searchParams.get('room')?.trim();
    if (!requestedSlug || !activeOrganization || room.inCall) return;
    if (autoJoinedSlugRef.current === requestedSlug) return;

    autoJoinedSlugRef.current = requestedSlug;
    const requestedTitle = searchParams.get('title')?.trim() || 'Sala Ejecutiva UBIKA';
    setSearchParams({}, { replace: true });
    void room.joinRoom({ slug: requestedSlug, title: requestedTitle, startWithVideo: true });
  }, [activeOrganization, room, searchParams, setSearchParams]);

  const pastMeetingDocs = useMemo(() => {
    const docs = documentsQuery.data ?? [];
    return docs.filter(
      (d) =>
        d.category === 'Decisiones y Actas' ||
        d.tags.some((t) => t.toLowerCase().includes('acta') || t.toLowerCase().includes('reunion')),
    );
  }, [documentsQuery.data]);

  async function handleCopyInviteLink() {
    if (!room.roomSlug || typeof window === 'undefined') return;
    const baseUrl = buildPublicMeetingShareUrl(
      room.roomSlug,
      room.roomTitle,
      window.location,
    );
    const urlObj = new URL(baseUrl);
    if (activeOrganization?.id) {
      urlObj.searchParams.set('org', activeOrganization.id);
    }
    const url = urlObj.toString();
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2400);
    } catch {
      // Ignore clipboard failures
    }

    if (
      Capacitor.isNativePlatform() &&
      typeof navigator.share === 'function'
    ) {
      try {
        await navigator.share({
          title: `Sala en vivo UBIKA: ${room.roomTitle}`,
          text: `Únete a nuestra reunión en UBIKA (${room.roomTitle}):`,
          url,
        });
      } catch {
        // User dismissed share sheet; clipboard already copied
      }
    }
  }

  async function handleFinishAndSummarize() {
    if (!activeOrganization) return;

    const capturedTitle = room.roomTitle || 'Reunión Ejecutiva';
    const capturedTranscript = [...room.transcript];
    if (voice.interimText.trim()) {
      capturedTranscript.push({
        id: `interim-${Date.now()}`,
        peerId: room.myPeerId,
        speakerName: fullName,
        text: voice.interimText.trim(),
        createdAt: new Date().toISOString(),
      });
    }
    const capturedNotes = room.sharedNotes.trim();
    const participantNames = Array.from(
      new Set([fullName, ...room.participants.map((p) => p.fullName)]),
    );

    voice.stopListening();
    room.leaveRoom();

    const compiledLines: string[] = [
      `Reunión: ${capturedTitle}`,
      `Participantes: ${participantNames.join(', ')}`,
    ];

    if (capturedTranscript.length > 0) {
      compiledLines.push('\nTranscripción de intervenciones:');
      for (const item of capturedTranscript) {
        const hhmm = new Date(item.createdAt).toTimeString().slice(0, 5);
        compiledLines.push(`[${hhmm}] ${item.speakerName}: ${item.text}`);
      }
    }

    if (capturedNotes) {
      compiledLines.push(`\nApuntes compartidos de la sala:\n${capturedNotes}`);
    }

    const rawPayload = compiledLines.join('\n');
    if (capturedTranscript.length === 0 && !capturedNotes) {
      setSummaryError(
        'La llamada finalizó sin intervenciones ni apuntes registrados para resumir.',
      );
      return;
    }

    setSummaryError(null);
    setIsSummarizing(true);

    try {
      const result = await aiService.extractMeetingIntelligence({
        organizationId: activeOrganization.id,
        organizationName: activeOrganization.name,
        rawNotes: rawPayload,
        meetingTitle: capturedTitle,
      });

      setExtractedSummary(result);
      setSelectedDecisions(
        Object.fromEntries(result.decisions.map((_, idx) => [idx, true])),
      );
      setSelectedProjects(
        Object.fromEntries(result.projects.map((_, idx) => [idx, true])),
      );
      setSelectedProcesses(
        Object.fromEntries(result.processes.map((_, idx) => [idx, true])),
      );
    } catch (err) {
      setSummaryError(toAppError(err).message);
    } finally {
      setIsSummarizing(false);
    }
  }

  async function handleSavePostMeetingMemory() {
    if (!extractedSummary || !activeOrganization || !user) return;
    setSummaryError(null);
    setIsPersisting(true);

    try {
      const fileName = slugifyFileName(extractedSummary.documentTitle);
      const mdFile = new File([extractedSummary.structuredMarkdown], fileName, {
        type: 'text/markdown',
      });

      const uploaded = await documentService.uploadAndProcessDocument({
        organizationId: activeOrganization.id,
        userId: user.id,
        file: mdFile,
        title: extractedSummary.documentTitle,
        category: extractedSummary.category || 'Decisiones y Actas',
        tags:
          extractedSummary.tags.length > 0
            ? Array.from(new Set([...extractedSummary.tags, 'reunion', 'acta']))
            : ['reunion', 'acta'],
      });

      const docId = uploaded.documentId;
      const today = new Date().toISOString().slice(0, 10);

      let firstProjectId: string | null = null;
      let createdPrj = 0;
      for (let i = 0; i < extractedSummary.projects.length; i += 1) {
        if (!selectedProjects[i]) continue;
        const prj = extractedSummary.projects[i];
        if (!prj) continue;
        const pid = await projectService.createProject({
          organizationId: activeOrganization.id,
          actorId: user.id,
          name: prj.name,
          code: prj.code || null,
          description: prj.description,
          status: prj.status,
          priority: prj.priority,
          ownerId: user.id,
          startDate: today,
          targetDate: null,
          pendingItems: prj.pendingItems.slice(0, 12),
          documentIds: [docId],
        });
        if (!firstProjectId) firstProjectId = pid;
        createdPrj += 1;
      }

      let createdDec = 0;
      for (let i = 0; i < extractedSummary.decisions.length; i += 1) {
        if (!selectedDecisions[i]) continue;
        const dec = extractedSummary.decisions[i];
        if (!dec) continue;
        await decisionService.createDecision({
          organizationId: activeOrganization.id,
          actorId: user.id,
          projectId: firstProjectId,
          title: dec.title,
          description: dec.description,
          decisionDate: today,
          ownerId: user.id,
          rationale: dec.rationale,
          expectedOutcome: dec.expectedOutcome || null,
          status: dec.status,
          documentIds: [docId],
        });
        createdDec += 1;
      }

      let createdProc = 0;
      for (let i = 0; i < extractedSummary.processes.length; i += 1) {
        if (!selectedProcesses[i]) continue;
        const proc = extractedSummary.processes[i];
        if (!proc) continue;
        await processService.createProcess({
          organizationId: activeOrganization.id,
          actorId: user.id,
          title: proc.title,
          category: proc.category || 'Operaciones',
          summary: proc.summary,
          steps: proc.steps.length > 0 ? proc.steps : [proc.summary],
          ownerId: user.id,
          status: 'active',
          version: 1,
          documentIds: [docId],
        });
        createdProc += 1;
      }

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['memory', 'documents'] }),
        queryClient.invalidateQueries({ queryKey: ['operations', 'projects'] }),
        queryClient.invalidateQueries({ queryKey: ['operations', 'decisions'] }),
        queryClient.invalidateQueries({ queryKey: ['operations', 'processes'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      ]);

      setExtractedSummary(null);
      setSavedBanner(
        `Memoria de reunión guardada: Acta indexada (${uploaded.chunkCount} fragmentos) + ${createdDec} decisiones, ${createdPrj} proyectos y ${createdProc} procesos vinculados.`,
      );
    } catch (err) {
      setSummaryError(toAppError(err).message);
    } finally {
      setIsPersisting(false);
    }
  }

  const remoteParticipants = room.participants.filter((p) => p.peerId !== room.myPeerId);
  const totalTiles = 1 + remoteParticipants.length;

  // ============================================================================
  // PHASE 2: ACTIVE LIVE MEETING ROOM
  // ============================================================================
  if (room.inCall) {
    return (
      <div className="space-y-4">
        {/* Compact Live Room Top Bar */}
        <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border-subtle bg-surface px-4 py-3 shadow-[var(--shadow-card)]">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-mint/15 px-2.5 py-1 font-mono text-[11px] font-bold text-mint-dark">
              <span className="h-2 w-2 animate-pulse rounded-full bg-mint" />
              EN VIVO · {formatDuration(room.startedAt, nowMs)}
            </span>
            <div className="min-w-0">
              <h1 className="truncate font-sans text-sm font-bold text-navy sm:text-base">
                {room.roomTitle}
              </h1>
              <p className="truncate font-mono text-[11px] text-ink-muted">
                {totalTiles} {totalTiles === 1 ? 'participante conectado' : 'participantes conectados'} · Sala privada de {activeOrganization?.name}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" onClick={() => void handleCopyInviteLink()}>
              {copiedLink ? (
                <>
                  <Check className="h-3.5 w-3.5 text-mint-dark" />
                  Enlace copiado
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  Invitar miembro
                </>
              )}
            </Button>
          </div>
        </header>

        {room.mediaError && <Alert variant="warning">{room.mediaError}</Alert>}
        {voice.voiceError && <Alert variant="warning">{voice.voiceError}</Alert>}

        {/* Host Admission Queue (Accept / Reject incoming members & external guests) */}
        {room.knockRequests.length > 0 && (
          <div className="space-y-2">
            {room.knockRequests.map((req) => (
              <div
                key={req.peerId}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-electric/40 bg-electric/10 px-4 py-3 shadow-sm"
              >
                <div className="min-w-0">
                  <p className="text-xs font-bold text-navy sm:text-sm">
                    <span className="text-electric-dark">{req.fullName}</span> quiere unirse a la
                    llamada
                  </p>
                  <p className="font-mono text-[11px] text-ink-secondary">
                    {req.isGuest ? 'Invitado externo (sin cuenta)' : req.roleLabel}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => room.rejectParticipant(req.peerId)}
                  >
                    Rechazar
                  </Button>
                  <Button size="sm" onClick={() => room.admitParticipant(req.peerId)}>
                    Aceptar
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Main Split: Cinema Video Stage + Live AI Transcript & Shared Notes */}
        <div className="grid gap-4 lg:grid-cols-12 lg:items-start">
          {/* Left: Video Grid + Control Dock */}
          <div className="flex flex-col justify-between overflow-hidden rounded-2xl border border-navy/20 bg-[#0B1220] p-2 sm:p-4 lg:col-span-8 lg:max-h-[400px]">
            <div
              className={cn(
                'grid flex-1 gap-1.5 sm:min-h-[300px] sm:gap-3 lg:min-h-0 lg:overflow-y-auto',
                totalTiles === 1 ? 'grid-cols-1' : 'grid-cols-2',
              )}
            >
              {/* Local Participant Tile */}
              <div
                className={cn(
                  'relative flex items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-[#131D31] sm:min-h-[190px]',
                  totalTiles === 1 ? 'h-[150px] sm:h-[300px]' : 'h-[112px] sm:h-[220px]',
                )}
              >
                {room.videoEnabled && room.localStream?.getVideoTracks().length ? (
                  <MediaStreamVideo
                    stream={room.localStream}
                    muted
                    mirror={!room.isScreenSharing}
                  />
                ) : (
                  <div className="flex flex-col items-center gap-1 sm:gap-2">
                    <div className="flex h-9 w-9 items-center justify-center rounded-full border border-electric/40 bg-electric/20 font-sans text-xs font-bold text-white sm:h-16 sm:w-16 sm:text-lg">
                      {getInitials(fullName)}
                    </div>
                    <span className="text-[10px] text-slate-300 sm:text-xs">Cámara off</span>
                  </div>
                )}

                <div className="absolute bottom-1.5 left-1.5 right-1.5 flex items-center justify-between gap-1.5 sm:bottom-2.5 sm:left-2.5 sm:right-2.5 sm:gap-2">
                  <span className="inline-flex max-w-[78%] items-center gap-1 truncate rounded-md bg-black/65 px-2 py-0.5 text-[10px] font-medium text-white backdrop-blur-sm sm:rounded-lg sm:px-2.5 sm:py-1 sm:text-xs">
                    <span className="truncate">{fullName} (Tú)</span>
                    {room.isScreenSharing && (
                      <span className="rounded bg-electric px-1 py-0.5 text-[9px] sm:px-1.5 sm:text-[10px]">
                        Pantalla
                      </span>
                    )}
                  </span>
                  <span
                    className={cn(
                      'flex h-6 w-6 shrink-0 items-center justify-center rounded-md backdrop-blur-sm sm:h-7 sm:w-7 sm:rounded-lg',
                      room.audioEnabled ? 'bg-black/60 text-mint' : 'bg-danger/80 text-white',
                    )}
                  >
                    {room.audioEnabled ? (
                      <Mic className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                    ) : (
                      <MicOff className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                    )}
                  </span>
                </div>
              </div>

              {/* Remote Participant Tiles */}
              {remoteParticipants.map((peer) => {
                const remoteStream = room.remoteStreams[peer.peerId] ?? null;
                const videoTrack = remoteStream?.getVideoTracks()[0];
                const hasVideo =
                  peer.videoEnabled &&
                  Boolean(videoTrack && videoTrack.readyState === 'live');
                return (
                  <div
                    key={peer.peerId}
                    className="relative flex h-[112px] items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-[#131D31] sm:h-auto sm:min-h-[220px]"
                  >
                    <RemoteParticipantAudio stream={remoteStream} />
                    {hasVideo ? (
                      <MediaStreamVideo stream={remoteStream} />
                    ) : (
                      <div className="flex flex-col items-center gap-1 sm:gap-2">
                        <div className="flex h-9 w-9 items-center justify-center rounded-full border border-mint/40 bg-mint/20 font-sans text-xs font-bold text-white sm:h-16 sm:w-16 sm:text-lg">
                          {getInitials(peer.fullName)}
                        </div>
                        <span className="text-[10px] text-slate-300 sm:text-xs">
                          {peer.videoEnabled ? 'Conectando...' : peer.roleLabel}
                        </span>
                      </div>
                    )}

                    <div className="absolute bottom-1.5 left-1.5 right-1.5 flex items-center justify-between gap-1.5 sm:bottom-2.5 sm:left-2.5 sm:right-2.5 sm:gap-2">
                      <span className="inline-flex max-w-[78%] items-center gap-1 truncate rounded-md bg-black/65 px-2 py-0.5 text-[10px] font-medium text-white backdrop-blur-sm sm:rounded-lg sm:px-2.5 sm:py-1 sm:text-xs">
                        <span className="truncate">{peer.fullName}</span>
                      </span>
                      <span
                        className={cn(
                          'flex h-6 w-6 shrink-0 items-center justify-center rounded-md backdrop-blur-sm sm:h-7 sm:w-7 sm:rounded-lg',
                          peer.audioEnabled ? 'bg-black/60 text-mint' : 'bg-danger/80 text-white',
                        )}
                      >
                        {peer.audioEnabled ? (
                          <Mic className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                        ) : (
                          <MicOff className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                        )}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Live Subtitle Ribbon */}
            {captionsEnabled && voice.interimText && (
              <div className="mt-3 rounded-xl border border-white/10 bg-black/55 px-3.5 py-2 text-center text-xs text-slate-100">
                <span className="font-semibold text-mint">{fullName}: </span>
                {voice.interimText}
              </div>
            )}

            {/* Floating Control Dock */}
            <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2 border-t border-white/10 pt-3.5">
              <button
                type="button"
                onClick={room.toggleAudio}
                aria-label={room.audioEnabled ? 'Silenciar micrófono' : 'Activar micrófono'}
                className={cn(
                  'inline-flex h-10 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold transition-colors cursor-pointer',
                  room.audioEnabled
                    ? 'bg-white/10 text-white hover:bg-white/20'
                    : 'bg-danger text-white',
                )}
              >
                {room.audioEnabled ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
                <span className="hidden sm:inline">
                  {room.audioEnabled ? 'Micrófono' : 'Silenciado'}
                </span>
              </button>

              <button
                type="button"
                onClick={room.toggleVideo}
                aria-label={room.videoEnabled ? 'Apagar cámara' : 'Encender cámara'}
                className={cn(
                  'inline-flex h-10 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold transition-colors cursor-pointer',
                  room.videoEnabled
                    ? 'bg-white/10 text-white hover:bg-white/20'
                    : 'bg-danger text-white',
                )}
              >
                {room.videoEnabled ? (
                  <Video className="h-4 w-4" />
                ) : (
                  <VideoOff className="h-4 w-4" />
                )}
                <span className="hidden sm:inline">
                  {room.videoEnabled ? 'Cámara' : 'Sin video'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => void room.toggleScreenShare()}
                className={cn(
                  'hidden h-10 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold transition-colors sm:inline-flex cursor-pointer',
                  room.isScreenSharing
                    ? 'bg-electric text-white'
                    : 'bg-white/10 text-white hover:bg-white/20',
                )}
              >
                <MonitorUp className="h-4 w-4" />
                <span>{room.isScreenSharing ? 'Dejar pantalla' : 'Compartir'}</span>
              </button>

              <button
                type="button"
                onClick={() => setCaptionsEnabled((c) => !c)}
                className={cn(
                  'inline-flex h-10 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold transition-colors cursor-pointer',
                  captionsEnabled
                    ? 'bg-mint/20 text-mint ring-1 ring-mint/40'
                    : 'bg-white/10 text-slate-300 hover:bg-white/20',
                )}
              >
                <Captions className="h-4 w-4" />
                <span className="hidden sm:inline">Subtítulos IA</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  voice.stopListening();
                  room.leaveRoom();
                }}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-white/10 px-3.5 text-xs font-semibold text-slate-200 hover:bg-white/20 cursor-pointer"
              >
                <PhoneOff className="h-4 w-4 text-danger" />
                Salir
              </button>

              {canWrite && (
                <button
                  type="button"
                  onClick={() => void handleFinishAndSummarize()}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-electric px-4 text-xs font-bold text-white shadow-sm transition-colors hover:bg-electric-dark cursor-pointer"
                >
                  <Sparkles className="h-4 w-4" />
                  Finalizar y resumir con IA
                </button>
              )}
            </div>
          </div>

          {/* Right: Live Transcript & Shared Notes */}
          <Card className="flex h-[480px] flex-col overflow-hidden lg:col-span-4 lg:h-[400px]">
            <div className="grid shrink-0 grid-cols-2 gap-1 border-b border-border-subtle bg-cloud p-1.5">
              <button
                type="button"
                onClick={() => setSideTab('transcript')}
                className={cn(
                  'rounded-lg py-1.5 text-xs font-semibold transition-colors cursor-pointer',
                  sideTab === 'transcript'
                    ? 'bg-surface text-navy shadow-xs'
                    : 'text-ink-muted hover:text-navy',
                )}
              >
                Transcripción ({room.transcript.length})
              </button>
              <button
                type="button"
                onClick={() => setSideTab('notes')}
                className={cn(
                  'rounded-lg py-1.5 text-xs font-semibold transition-colors cursor-pointer',
                  sideTab === 'notes'
                    ? 'bg-surface text-navy shadow-xs'
                    : 'text-ink-muted hover:text-navy',
                )}
              >
                Apuntes compartidos
              </button>
            </div>

            {sideTab === 'transcript' ? (
              <div className="flex min-h-0 flex-1 flex-col justify-between p-3.5">
                <div className="flex-1 space-y-2.5 overflow-y-auto pr-1">
                  {room.transcript.length === 0 ? (
                    <div className="space-y-3 py-6 text-center">
                      <p className="text-xs leading-relaxed text-ink-muted">
                        Habla con el micrófono activo para transcribir automáticamente cada
                        intervención con nombre, o escribe un acuerdo abajo.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          room.appendTranscriptLine(
                            'Acordamos aprobar el esquema anual corporativo con SLA 99.9% para nuevos clientes.',
                          );
                          room.appendTranscriptLine(
                            'El proyecto Integración Pasarela Global pasa a prioridad alta; pendientes: validar webhooks y documentar plan de rollback.',
                          );
                          room.appendTranscriptLine(
                            'Definimos el proceso de Revisión Ejecutiva Semanal en 3 pasos: auditar métricas, resolver bloqueos y guardar acta en UBIKA.',
                          );
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-border-subtle bg-cloud px-2.5 py-1.5 text-[11px] font-semibold text-electric-dark hover:border-electric cursor-pointer"
                      >
                        <Wand2 className="h-3 w-3" />
                        Insertar diálogo de ejemplo (demo)
                      </button>
                    </div>
                  ) : (
                    room.transcript.map((item) => (
                      <div
                        key={item.id}
                        className="rounded-xl border border-border-subtle bg-cloud/70 px-3 py-2 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-navy">{item.speakerName}</span>
                          <span className="font-mono text-[10px] text-ink-muted">
                            {new Date(item.createdAt).toTimeString().slice(0, 5)}
                          </span>
                        </div>
                        <p className="mt-1 leading-relaxed text-ink-secondary">{item.text}</p>
                      </div>
                    ))
                  )}
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!manualLine.trim()) return;
                    room.appendTranscriptLine(manualLine);
                    setManualLine('');
                  }}
                  className="mt-3 flex items-center gap-1.5 border-t border-border-subtle pt-2.5"
                >
                  <input
                    type="text"
                    value={manualLine}
                    onChange={(e) => setManualLine(e.target.value)}
                    placeholder="Registrar acuerdo o intervención..."
                    className="h-9 min-w-0 flex-1 rounded-lg border border-border-subtle bg-cloud px-2.5 text-xs text-navy placeholder:text-neutral-gray focus:border-electric focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={!manualLine.trim()}
                    aria-label="Agregar intervención"
                    className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-navy text-cloud disabled:opacity-40 cursor-pointer"
                  >
                    <Send className="h-3.5 w-3.5" />
                  </button>
                </form>
              </div>
            ) : (
              <div className="flex flex-1 flex-col p-3.5">
                <p className="mb-2 text-[11px] text-ink-muted">
                  Sincronizado en tiempo real con todos los participantes de la sala:
                </p>
                <textarea
                  value={room.sharedNotes}
                  onChange={(e) => room.updateSharedNotes(e.target.value)}
                  placeholder="- Puntos clave del orden del día&#10;- Acuerdos preliminares&#10;- Responsables y fechas..."
                  className="w-full flex-1 resize-none rounded-xl border border-border-subtle bg-cloud p-3 text-xs leading-relaxed text-navy placeholder:text-neutral-gray focus:border-electric focus:bg-surface focus:outline-none"
                />
              </div>
            )}
          </Card>
        </div>
      </div>
    );
  }

  // ============================================================================
  // PHASE 3: POST-MEETING AI SUMMARY & 1-CLICK MEMORY COMMIT
  // ============================================================================
  if (isSummarizing || extractedSummary) {
    return (
      <div className="mx-auto max-w-4xl space-y-6">
        <header className="space-y-1.5 border-b border-border-subtle pb-5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="info">Cierre Inteligente de Reunión</Badge>
            {extractedSummary && (
              <Badge variant="verified">
                {extractedSummary.provider === 'gemini'
                  ? `Gemini (${extractedSummary.model})`
                  : 'Síntesis estructurada'}
              </Badge>
            )}
          </div>
          <h1 className="font-sans text-2xl font-bold tracking-tight text-navy">
            Resumen y apuntes generados por IA
          </h1>
          <p className="text-sm text-ink-secondary">
            Revisa los acuerdos detectados en la sesión antes de indexar el acta oficial y vincular
            todo en la memoria de {activeOrganization?.name}.
          </p>
        </header>

        {summaryError && <Alert variant="danger">{summaryError}</Alert>}

        {isSummarizing ? (
          <Card>
            <CardContent className="flex flex-col items-center justify-center gap-3 py-16 text-center">
              <span className="h-7 w-7 animate-spin rounded-full border-2 border-electric border-t-transparent" />
              <p className="font-sans text-sm font-semibold text-navy">
                Analizando intervenciones y apuntes de la reunión con Gemini...
              </p>
              <p className="max-w-md text-xs text-ink-secondary">
                Extrayendo resumen ejecutivo, decisiones aprobadas, iniciativas operativas y pasos
                de procesos.
              </p>
            </CardContent>
          </Card>
        ) : (
          extractedSummary && (
            <div className="space-y-5">
              {/* Executive Summary Card */}
              <Card className="border-electric/30 bg-surface">
                <CardHeader>
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle>{extractedSummary.documentTitle}</CardTitle>
                    <Badge variant="neutral">{extractedSummary.category}</Badge>
                  </div>
                  <CardDescription>
                    Se guardará e indexará automáticamente con vectores en UBIKA Memory.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="rounded-xl border border-border-subtle bg-cloud p-4 text-sm leading-relaxed text-navy">
                    {extractedSummary.executiveSummary}
                  </div>
                </CardContent>
              </Card>

              {/* Extracted Decisions / Projects / Processes */}
              <div className="grid gap-4 md:grid-cols-3">
                {/* Decisions */}
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="flex items-center gap-1.5 text-sm">
                      <GitCommitHorizontal className="h-4 w-4 text-mint-dark" />
                      Decisiones ({extractedSummary.decisions.length})
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2.5">
                    {extractedSummary.decisions.length === 0 ? (
                      <p className="text-xs text-ink-muted">Sin decisiones detectadas.</p>
                    ) : (
                      extractedSummary.decisions.map((dec, idx) => (
                        <label
                          key={idx}
                          className="flex cursor-pointer items-start gap-2 rounded-xl border border-border-subtle bg-cloud/70 p-2.5 text-xs"
                        >
                          <input
                            type="checkbox"
                            checked={Boolean(selectedDecisions[idx])}
                            onChange={(e) =>
                              setSelectedDecisions((p) => ({ ...p, [idx]: e.target.checked }))
                            }
                            className="mt-0.5 h-4 w-4 rounded"
                          />
                          <div>
                            <p className="font-semibold text-navy">{dec.title}</p>
                            <p className="mt-0.5 text-[11px] text-ink-secondary">{dec.rationale}</p>
                          </div>
                        </label>
                      ))
                    )}
                  </CardContent>
                </Card>

                {/* Projects */}
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="flex items-center gap-1.5 text-sm">
                      <FolderKanban className="h-4 w-4 text-purple-600" />
                      Proyectos ({extractedSummary.projects.length})
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2.5">
                    {extractedSummary.projects.length === 0 ? (
                      <p className="text-xs text-ink-muted">Sin proyectos detectados.</p>
                    ) : (
                      extractedSummary.projects.map((prj, idx) => (
                        <label
                          key={idx}
                          className="flex cursor-pointer items-start gap-2 rounded-xl border border-border-subtle bg-cloud/70 p-2.5 text-xs"
                        >
                          <input
                            type="checkbox"
                            checked={Boolean(selectedProjects[idx])}
                            onChange={(e) =>
                              setSelectedProjects((p) => ({ ...p, [idx]: e.target.checked }))
                            }
                            className="mt-0.5 h-4 w-4 rounded"
                          />
                          <div>
                            <p className="font-semibold text-navy">{prj.name}</p>
                            <p className="mt-0.5 text-[11px] text-ink-secondary">
                              {prj.pendingItems.length} pendientes · {prj.status}
                            </p>
                          </div>
                        </label>
                      ))
                    )}
                  </CardContent>
                </Card>

                {/* Processes */}
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="flex items-center gap-1.5 text-sm">
                      <BookOpenCheck className="h-4 w-4 text-sky-600" />
                      Procesos ({extractedSummary.processes.length})
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2.5">
                    {extractedSummary.processes.length === 0 ? (
                      <p className="text-xs text-ink-muted">Sin procesos detectados.</p>
                    ) : (
                      extractedSummary.processes.map((proc, idx) => (
                        <label
                          key={idx}
                          className="flex cursor-pointer items-start gap-2 rounded-xl border border-border-subtle bg-cloud/70 p-2.5 text-xs"
                        >
                          <input
                            type="checkbox"
                            checked={Boolean(selectedProcesses[idx])}
                            onChange={(e) =>
                              setSelectedProcesses((p) => ({ ...p, [idx]: e.target.checked }))
                            }
                            className="mt-0.5 h-4 w-4 rounded"
                          />
                          <div>
                            <p className="font-semibold text-navy">{proc.title}</p>
                            <p className="mt-0.5 text-[11px] text-ink-secondary">
                              {proc.steps.length} pasos estructurados
                            </p>
                          </div>
                        </label>
                      ))
                    )}
                  </CardContent>
                </Card>
              </div>

              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <Button
                  variant="secondary"
                  disabled={isPersisting}
                  onClick={() => setExtractedSummary(null)}
                >
                  Descartar resumen
                </Button>
                <Button
                  onClick={() => void handleSavePostMeetingMemory()}
                  isLoading={isPersisting}
                >
                  <CheckCircle2 className="h-4 w-4" />
                  Guardar Acta Indexada y Vincular Todo en UBIKA
                </Button>
              </div>
            </div>
          )
        )}
      </div>
    );
  }

  // ============================================================================
  // WAITING ROOM / REJECTED STATE FOR INTERNAL MEMBERS
  // ============================================================================
  if (room.knockStatus === 'waiting' || room.knockStatus === 'rejected') {
    return (
      <div className="mx-auto max-w-md py-12">
        <Card>
          <CardContent className="flex flex-col items-center gap-4 py-10 text-center">
            {room.knockStatus === 'waiting' ? (
              <>
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-electric/10 text-electric">
                  <Video className="h-6 w-6 animate-pulse" />
                </div>
                <div className="space-y-1">
                  <h2 className="font-sans text-lg font-bold text-navy">{room.roomTitle}</h2>
                  <p className="text-xs leading-relaxed text-ink-secondary">
                    Esperando a que el anfitrión acepte tu ingreso a la llamada...
                  </p>
                </div>
                <Button variant="secondary" size="sm" onClick={room.cancelKnock}>
                  Cancelar solicitud
                </Button>
              </>
            ) : (
              <>
                <div className="space-y-1">
                  <h2 className="font-sans text-lg font-bold text-navy">Acceso no admitido</h2>
                  <p className="text-xs leading-relaxed text-ink-secondary">
                    El anfitrión no admitió tu ingreso a esta reunión.
                  </p>
                </div>
                <Button variant="secondary" size="sm" onClick={room.cancelKnock}>
                  Volver a Reuniones
                </Button>
              </>
            )}
          </CardContent>
        </Card>
      </div>
    );
  }

  // ============================================================================
  // PHASE 1: MEETINGS LOBBY & PAST MINUTES
  // ============================================================================
  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-3 border-b border-border-subtle pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="verified">Salas en Vivo · WebRTC + IA</Badge>
            {activeRooms.length > 0 && (
              <Badge variant="info">{activeRooms.length} sala activa ahora</Badge>
            )}
          </div>
          <h1 className="font-sans text-2xl font-bold tracking-tight text-navy">
            Reuniones con memoria automática
          </h1>
          <p className="max-w-2xl text-sm text-ink-secondary">
            Reúnete por video y voz directamente en{' '}
            <strong className="font-semibold text-navy">
              {activeOrganization?.name ?? 'tu empresa'}
            </strong>
            . Al finalizar, Gemini genera los apuntes ejecutivos, indexa el acta y vincula
            decisiones, proyectos y procesos.
          </p>
        </div>

        <Link
          to="/memory?tab=graph"
          className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-border-subtle bg-surface px-3 text-xs font-semibold text-navy hover:border-electric"
        >
          <Network className="h-3.5 w-3.5 text-electric" />
          Ver Grafo vivo
        </Link>
      </header>

      {savedBanner && <Alert variant="success">{savedBanner}</Alert>}
      {summaryError && <Alert variant="warning">{summaryError}</Alert>}

      {/* Active Organization Rooms (1-Click Join!) */}
      {activeRooms.length > 0 && (
        <section className="space-y-3">
          <h2 className="flex items-center gap-2 font-sans text-sm font-bold text-navy">
            <Radio className="h-4 w-4 animate-pulse text-mint-dark" />
            Salas en curso en tu organización
          </h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {activeRooms.map((r) => (
              <Card key={r.roomSlug} className="border-mint/40 bg-mint/[0.04]">
                <CardContent className="flex items-center justify-between gap-3 p-4">
                  <div className="min-w-0 space-y-1">
                    <p className="truncate font-sans text-sm font-bold text-navy">
                      {r.roomTitle}
                    </p>
                    <p className="truncate text-xs text-ink-secondary">
                      <Users className="mr-1 inline h-3.5 w-3.5 text-mint-dark" />
                      {r.participantCount}{' '}
                      {r.participantCount === 1 ? 'participante' : 'participantes'}:{' '}
                      {r.participants.join(', ')}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    onClick={() =>
                      room.requestJoinRoom({
                        slug: r.roomSlug,
                        title: r.roomTitle,
                        startWithVideo,
                      })
                    }
                  >
                    <Video className="h-3.5 w-3.5" />
                    Solicitar unirse
                  </Button>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>
      )}

      {/* Launch New Room + Past AI Minutes */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle>Iniciar nueva sala en vivo</CardTitle>
            <CardDescription>
              Cualquier miembro de tu organización verá la sala activa y podrá entrar en un clic.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Input
              label="Título de la reunión"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Ej. Comité Operativo Q4"
            />

            <div className="flex flex-wrap gap-1.5">
              {[
                'Comité Estratégico Semanal',
                'Revisión de Proyectos en Riesgo',
                'Alineación Comercial y SLA',
              ].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setNewTitle(preset)}
                  className="rounded-lg border border-border-subtle bg-cloud px-2.5 py-1 text-[11px] font-medium text-ink-secondary hover:border-electric hover:text-navy cursor-pointer"
                >
                  {preset}
                </button>
              ))}
            </div>

            <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-border-subtle bg-cloud px-3 py-2.5 text-xs text-navy">
              <input
                type="checkbox"
                checked={startWithVideo}
                onChange={(e) => setStartWithVideo(e.target.checked)}
                className="h-4 w-4 rounded"
              />
              Entrar con cámara encendida y subtítulos IA activos
            </label>

            <Button
              className="w-full"
              onClick={() => {
                const cleanTitle = newTitle.trim() || 'Sala Ejecutiva UBIKA';
                void room.joinRoom({
                  slug: createRoomSlug(cleanTitle),
                  title: cleanTitle,
                  startWithVideo,
                });
              }}
            >
              <Video className="h-4 w-4" />
              Abrir sala en vivo ahora
            </Button>

            {/* Join via shared link or code (handy on Android APK) */}
            <div className="border-t border-border-subtle pt-3.5 space-y-2">
              <p className="text-xs font-semibold text-navy">
                ¿Te compartieron un enlace o código de sala?
              </p>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const parsed = parseMeetingRoomInput(joinLinkInput);
                  if (!parsed) return;
                  setJoinLinkInput('');
                  room.requestJoinRoom({
                    slug: parsed.slug,
                    title: parsed.title || 'Sala Ejecutiva UBIKA',
                    startWithVideo,
                  });
                }}
                className="flex items-center gap-2"
              >
                <input
                  type="text"
                  value={joinLinkInput}
                  onChange={(e) => setJoinLinkInput(e.target.value)}
                  placeholder="Pega enlace o código de sala..."
                  className="h-9 min-w-0 flex-1 rounded-lg border border-border-subtle bg-cloud px-3 text-xs text-navy placeholder:text-neutral-gray focus:border-electric focus:outline-none"
                />
                <Button
                  type="submit"
                  variant="secondary"
                  size="sm"
                  disabled={!parseMeetingRoomInput(joinLinkInput)}
                >
                  Entrar
                </Button>
              </form>
            </div>
          </CardContent>
        </Card>

        {/* Recent AI Meeting Minutes */}
        <Card className="lg:col-span-7">
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <div>
                <CardTitle>Actas y resúmenes recientes</CardTitle>
                <CardDescription>
                  Memorias de reuniones ya indexadas en búsqueda vectorial.
                </CardDescription>
              </div>
              <Badge variant="neutral">{pastMeetingDocs.length}</Badge>
            </div>
          </CardHeader>
          <CardContent>
            {pastMeetingDocs.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border-subtle bg-cloud/60 px-4 py-8 text-center text-xs text-ink-muted">
                Aún no hay actas registradas. Inicia una reunión arriba y finalízala con IA para
                generar tu primer resumen indexado automáticamente.
              </p>
            ) : (
              <div className="divide-y divide-border-subtle">
                {pastMeetingDocs.slice(0, 6).map((doc) => (
                  <div
                    key={doc.id}
                    className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-navy">{doc.title}</p>
                      <p className="font-mono text-[11px] text-ink-muted">
                        {doc.chunkCount} fragmentos indexados · {formatRelativeTime(doc.createdAt)}
                      </p>
                    </div>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => navigate('/memory')}
                    >
                      <FileText className="h-3.5 w-3.5" />
                      Ver acta
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
