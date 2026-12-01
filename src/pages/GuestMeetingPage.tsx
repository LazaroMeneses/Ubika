import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Clock3,
  Lock,
  Mic,
  MicOff,
  PhoneOff,
  ShieldCheck,
  Video,
  VideoOff,
  XCircle,
} from 'lucide-react';
import { useParams, useSearchParams } from 'react-router-dom';
import { UbikaMark } from '@/components/brand/UbikaMark';
import { Alert } from '@/components/ui/Alert';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { useLiveMeetingRoom } from '@/features/meetings/useLiveMeetingRoom';
import { cn } from '@/utils/cn';

function getInitials(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('') || 'IN'
  );
}

function GuestMediaVideo({
  stream,
  mirror = false,
}: {
  stream: MediaStream | null;
  mirror?: boolean;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const el = videoRef.current;
    if (!el || !stream) return;
    el.srcObject = new MediaStream(stream.getVideoTracks());
    void el.play().catch(() => {});
  }, [stream]);

  if (!stream || stream.getVideoTracks().length === 0) return null;

  return (
    <video
      ref={videoRef}
      autoPlay
      playsInline
      muted
      onLoadedMetadata={(e) => {
        void e.currentTarget.play().catch(() => {});
      }}
      className={cn('h-full w-full object-cover', mirror && '-scale-x-100')}
    />
  );
}

function GuestRemoteAudio({ stream }: { stream: MediaStream | null }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    const el = audioRef.current;
    if (!el || !stream) return;
    const audioTracks = stream.getAudioTracks();
    if (audioTracks.length === 0) return;
    el.srcObject = new MediaStream(audioTracks);
    void el.play().catch(() => {});
  }, [stream]);

  if (!stream || stream.getAudioTracks().length === 0) return null;
  return <audio ref={audioRef} autoPlay playsInline className="hidden" />;
}

export function GuestMeetingPage() {
  const { roomSlug = '' } = useParams();
  const [searchParams] = useSearchParams();

  const organizationId = searchParams.get('org')?.trim() || undefined;
  const roomTitle = searchParams.get('title')?.trim() || 'Reunión Privada UBIKA';

  const guestId = useMemo(
    () => `guest-${Math.random().toString(36).slice(2, 10)}`,
    [],
  );

  const [guestName, setGuestName] = useState('');
  const [startWithVideo, setStartWithVideo] = useState(true);

  const room = useLiveMeetingRoom({
    organizationId,
    userId: guestId,
    fullName: guestName.trim() || 'Invitado externo',
    roleLabel: 'Invitado externo',
  });

  const remoteParticipants = room.participants.filter((p) => p.peerId !== room.myPeerId);
  const totalTiles = 1 + remoteParticipants.length;

  // ============================================================================
  // IN CALL VIEW (Isolated from rest of UBIKA workspace)
  // ============================================================================
  if (room.inCall) {
    return (
      <div className="min-h-dvh bg-[#0B1220] px-3 py-4 text-cloud sm:px-6">
        <div className="mx-auto max-w-5xl space-y-4">
          <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#131D31] px-4 py-3">
            <div className="flex items-center gap-3">
              <UbikaMark variant="reverse-horizontal" sizeClassName="h-6" />
              <div className="h-5 w-px bg-white/15" />
              <div>
                <h1 className="font-sans text-sm font-bold text-white">{room.roomTitle}</h1>
                <p className="font-mono text-[11px] text-mint">
                  EN VIVO · {totalTiles}{' '}
                  {totalTiles === 1 ? 'participante' : 'participantes'}
                </p>
              </div>
            </div>
            <Badge variant="verified">Invitado admitido</Badge>
          </header>

          {room.mediaError && <Alert variant="warning">{room.mediaError}</Alert>}

          <div
            className={cn(
              'grid gap-2.5 sm:gap-3',
              totalTiles === 1 ? 'grid-cols-1' : 'grid-cols-2',
            )}
          >
            {/* Local Guest Tile */}
            <div
              className={cn(
                'relative flex items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-[#131D31] sm:min-h-[240px]',
                totalTiles === 1 ? 'h-[220px] sm:h-[340px]' : 'h-[140px] sm:h-[260px]',
              )}
            >
              {room.videoEnabled && room.localStream?.getVideoTracks().length ? (
                <GuestMediaVideo stream={room.localStream} mirror={!room.isScreenSharing} />
              ) : (
                <div className="flex flex-col items-center gap-1.5">
                  <div className="flex h-12 w-12 items-center justify-center rounded-full bg-electric/25 font-sans text-sm font-bold text-white">
                    {getInitials(guestName || 'IN')}
                  </div>
                  <span className="text-[11px] text-slate-300">Cámara off</span>
                </div>
              )}
              <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between">
                <span className="rounded-md bg-black/65 px-2 py-0.5 text-[11px] font-medium text-white">
                  {guestName.trim() || 'Tú'} (Tú)
                </span>
              </div>
            </div>

            {/* Remote Host / Members */}
            {remoteParticipants.map((peer) => {
              const remoteStream = room.remoteStreams[peer.peerId] ?? null;
              const videoTrack = remoteStream?.getVideoTracks()[0];
              const hasVideo =
                peer.videoEnabled && Boolean(videoTrack && videoTrack.readyState === 'live');
              return (
                <div
                  key={peer.peerId}
                  className="relative flex h-[140px] items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-[#131D31] sm:h-[260px]"
                >
                  <GuestRemoteAudio stream={remoteStream} />
                  {hasVideo ? (
                    <GuestMediaVideo stream={remoteStream} />
                  ) : (
                    <div className="flex flex-col items-center gap-1.5">
                      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-mint/20 font-sans text-sm font-bold text-white">
                        {getInitials(peer.fullName)}
                      </div>
                      <span className="text-[11px] text-slate-300">{peer.roleLabel}</span>
                    </div>
                  )}
                  <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between">
                    <span className="rounded-md bg-black/65 px-2 py-0.5 text-[11px] font-medium text-white">
                      {peer.fullName}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
            <button
              type="button"
              onClick={room.toggleAudio}
              className={cn(
                'inline-flex h-10 items-center gap-2 rounded-xl px-4 text-xs font-semibold cursor-pointer',
                room.audioEnabled ? 'bg-white/10 text-white' : 'bg-danger text-white',
              )}
            >
              {room.audioEnabled ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
              {room.audioEnabled ? 'Micrófono' : 'Silenciado'}
            </button>

            <button
              type="button"
              onClick={room.toggleVideo}
              className={cn(
                'inline-flex h-10 items-center gap-2 rounded-xl px-4 text-xs font-semibold cursor-pointer',
                room.videoEnabled ? 'bg-white/10 text-white' : 'bg-danger text-white',
              )}
            >
              {room.videoEnabled ? (
                <Video className="h-4 w-4" />
              ) : (
                <VideoOff className="h-4 w-4" />
              )}
              {room.videoEnabled ? 'Cámara' : 'Sin video'}
            </button>

            <button
              type="button"
              onClick={room.leaveRoom}
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-danger px-5 text-xs font-bold text-white cursor-pointer"
            >
              <PhoneOff className="h-4 w-4" />
              Salir de la reunión
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ============================================================================
  // WAITING ROOM / REJECTED / KNOCK PORTAL
  // ============================================================================
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-cloud px-4 py-10">
      <div className="w-full max-w-md space-y-6">
        <div className="flex flex-col items-center gap-2 text-center">
          <UbikaMark variant="primary-horizontal" sizeClassName="h-8" />
          <span className="inline-flex items-center gap-1.5 rounded-full border border-border-subtle bg-surface px-3 py-1 font-mono text-[11px] font-semibold text-ink-secondary">
            <Lock className="h-3 w-3 text-mint-dark" />
            Sala privada con admisión del anfitrión
          </span>
        </div>

        {!organizationId || !roomSlug ? (
          <Alert variant="danger" title="Enlace de reunión incompleto">
            Este enlace no contiene los datos de la sala. Pide al anfitrión que te comparta el
            enlace completo desde UBIKA.
          </Alert>
        ) : room.knockStatus === 'waiting' ? (
          <Card>
            <CardContent className="flex flex-col items-center gap-4 py-10 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-electric/10 text-electric">
                <Clock3 className="h-7 w-7 animate-pulse" />
              </div>
              <div className="space-y-1">
                <h1 className="font-sans text-lg font-bold text-navy">{roomTitle}</h1>
                <p className="text-xs leading-relaxed text-ink-secondary">
                  Solicitando ingreso como <strong className="text-navy">{guestName}</strong>.
                  Esperando a que el anfitrión te acepte en la llamada...
                </p>
              </div>
              <Button variant="secondary" size="sm" onClick={room.cancelKnock}>
                Cancelar solicitud
              </Button>
            </CardContent>
          </Card>
        ) : room.knockStatus === 'rejected' ? (
          <Card>
            <CardContent className="flex flex-col items-center gap-4 py-10 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-danger/10 text-danger">
                <XCircle className="h-7 w-7" />
              </div>
              <div className="space-y-1">
                <h1 className="font-sans text-lg font-bold text-navy">Acceso no admitido</h1>
                <p className="text-xs leading-relaxed text-ink-secondary">
                  El anfitrión no admitió tu ingreso a esta reunión privada.
                </p>
              </div>
              <Button variant="secondary" size="sm" onClick={room.cancelKnock}>
                Volver
              </Button>
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardHeader>
              <CardTitle>{roomTitle}</CardTitle>
              <CardDescription>
                No necesitas registrarte. Escribe tu nombre para solicitar acceso al anfitrión.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!guestName.trim()) return;
                  room.requestJoinRoom({
                    slug: roomSlug,
                    title: roomTitle,
                    startWithVideo,
                    guestName: guestName.trim(),
                    isGuest: true,
                  });
                }}
                className="space-y-4"
              >
                <Input
                  label="Tu nombre completo"
                  placeholder="Ej. Carlos Mendoza (Cliente)"
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  required
                />

                <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-border-subtle bg-cloud px-3 py-2.5 text-xs text-navy">
                  <input
                    type="checkbox"
                    checked={startWithVideo}
                    onChange={(e) => setStartWithVideo(e.target.checked)}
                    className="h-4 w-4 rounded"
                  />
                  Entrar con cámara encendida
                </label>

                <Button type="submit" className="w-full" disabled={!guestName.trim()}>
                  <ShieldCheck className="h-4 w-4" />
                  Solicitar unirse a la reunión
                </Button>
              </form>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
