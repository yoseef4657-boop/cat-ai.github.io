import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Mic, MicOff, Plus, X } from 'lucide-react';

export interface VoiceTranscriptEntry {
  role: 'user' | 'assistant';
  text: string;
}

interface VoiceModeOverlayProps {
  open: boolean;
  onClose: (transcript: VoiceTranscriptEntry[], pendingText?: string) => void;
  onTriggerShare: () => void;
}

type VoiceStatus = 'connecting' | 'listening' | 'speaking' | 'muted' | 'error';

function floatTo16BitPcmBase64(input: Float32Array): string {
  const buffer = new ArrayBuffer(input.length * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < input.length; i++) {
    const s = Math.max(-1, Math.min(1, input[i]));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64PcmToFloat32(base64: string): Float32Array<ArrayBuffer> {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const samples = Math.floor(bytes.byteLength / 2);
  const out = new Float32Array(new ArrayBuffer(samples * 4));
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let i = 0; i < samples; i++) {
    out[i] = view.getInt16(i * 2, true) / 0x8000;
  }
  return out;
}

export function VoiceModeOverlay({
  open,
  onClose,
  onTriggerShare,
}: VoiceModeOverlayProps) {
  const [status, setStatus] = useState<VoiceStatus>('connecting');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  const [userLiveText, setUserLiveText] = useState('');
  const [assistantLiveText, setAssistantLiveText] = useState('');
  const [audioLevel, setAudioLevel] = useState(0);
  const [typedQuery, setTypedQuery] = useState('');

  const wsRef = useRef<WebSocket | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const isMutedRef = useRef<boolean>(false);
  const transcriptLogRef = useRef<VoiceTranscriptEntry[]>([]);
  const userDraftRef = useRef<string>('');
  const assistantDraftRef = useRef<string>('');
  const speakingTimerRef = useRef<number | null>(null);

  useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);

  const stopPlayback = useCallback(() => {
    for (const source of activeSourcesRef.current) {
      try {
        source.stop();
      } catch {
        // already stopped
      }
    }
    activeSourcesRef.current.clear();
    nextStartTimeRef.current = 0;
  }, []);

  const cleanup = useCallback(() => {
    stopPlayback();
    if (speakingTimerRef.current) {
      window.clearTimeout(speakingTimerRef.current);
      speakingTimerRef.current = null;
    }
    if (processorRef.current) {
      try {
        processorRef.current.disconnect();
      } catch {
        // ignore
      }
      processorRef.current.onaudioprocess = null;
      processorRef.current = null;
    }
    if (micStreamRef.current) {
      for (const track of micStreamRef.current.getTracks()) {
        track.stop();
      }
      micStreamRef.current = null;
    }
    if (inputCtxRef.current) {
      inputCtxRef.current.close().catch(() => undefined);
      inputCtxRef.current = null;
    }
    if (outputCtxRef.current) {
      outputCtxRef.current.close().catch(() => undefined);
      outputCtxRef.current = null;
    }
    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }
  }, [stopPlayback]);

  const playPcmChunk = useCallback((base64: string) => {
    const outCtx = outputCtxRef.current;
    if (!outCtx) return;

    const floatSamples = base64PcmToFloat32(base64);
    if (floatSamples.length === 0) return;

    const audioBuffer = outCtx.createBuffer(1, floatSamples.length, 24000);
    audioBuffer.copyToChannel(floatSamples, 0);

    const source = outCtx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(outCtx.destination);

    const now = outCtx.currentTime;
    const startAt = Math.max(now, nextStartTimeRef.current);
    source.start(startAt);
    nextStartTimeRef.current = startAt + audioBuffer.duration;

    activeSourcesRef.current.add(source);
    setStatus('speaking');

    let sumSq = 0;
    for (let i = 0; i < floatSamples.length; i += 8) {
      sumSq += floatSamples[i] * floatSamples[i];
    }
    const rms = Math.sqrt(sumSq / Math.max(1, floatSamples.length / 8));
    setAudioLevel(Math.min(1, rms * 4.5));

    source.onended = () => {
      activeSourcesRef.current.delete(source);
      if (activeSourcesRef.current.size === 0) {
        if (speakingTimerRef.current) {
          window.clearTimeout(speakingTimerRef.current);
        }
        speakingTimerRef.current = window.setTimeout(() => {
          setStatus(isMutedRef.current ? 'muted' : 'listening');
          setAudioLevel(0);
        }, 200);
      }
    };
  }, []);

  useEffect(() => {
    if (!open) return;

    let cancelled = false;
    setStatus('connecting');
    setErrorMessage(null);
    setIsMuted(false);
    isMutedRef.current = false;
    setUserLiveText('');
    setAssistantLiveText('');
    setTypedQuery('');
    transcriptLogRef.current = [];
    userDraftRef.current = '';
    assistantDraftRef.current = '';

    const start = async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error('المتصفح الحالي لا يدعم الوصول إلى الميكروفون.');
        }

        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });

        if (cancelled) {
          for (const t of stream.getTracks()) t.stop();
          return;
        }
        micStreamRef.current = stream;

        const inputCtx = new AudioContext({ sampleRate: 16000 });
        const outputCtx = new AudioContext({ sampleRate: 24000 });
        inputCtxRef.current = inputCtx;
        outputCtxRef.current = outputCtx;

        await inputCtx.resume().catch(() => undefined);
        await outputCtx.resume().catch(() => undefined);

        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const ws = new WebSocket(`${protocol}//${window.location.host}/live`);
        wsRef.current = ws;

        ws.onopen = () => {
          if (cancelled) return;
          setStatus('listening');

          const sourceNode = inputCtx.createMediaStreamSource(stream);
          const processor = inputCtx.createScriptProcessor(4096, 1, 1);
          processorRef.current = processor;

          sourceNode.connect(processor);
          processor.connect(inputCtx.destination);

          processor.onaudioprocess = (e) => {
            if (isMutedRef.current || ws.readyState !== WebSocket.OPEN) return;
            const channelData = e.inputBuffer.getChannelData(0);

            if (activeSourcesRef.current.size === 0) {
              let sumSq = 0;
              for (let i = 0; i < channelData.length; i += 16) {
                sumSq += channelData[i] * channelData[i];
              }
              const rms = Math.sqrt(sumSq / Math.max(1, channelData.length / 16));
              setAudioLevel(Math.min(1, rms * 5.2));
            }

            const base64 = floatTo16BitPcmBase64(channelData);
            ws.send(JSON.stringify({ audio: base64 }));
          };
        };

        ws.onmessage = (event) => {
          if (cancelled) return;
          try {
            const msg = JSON.parse(String(event.data)) as {
              status?: string;
              audio?: string;
              inputTranscript?: string;
              outputTranscript?: string;
              interrupted?: boolean;
              turnComplete?: boolean;
              error?: string;
            };

            if (msg.error) {
              setErrorMessage(msg.error);
              setStatus('error');
              return;
            }

            if (msg.interrupted) {
              stopPlayback();
              setStatus(isMutedRef.current ? 'muted' : 'listening');
              setAudioLevel(0);
              return;
            }

            if (msg.inputTranscript) {
              userDraftRef.current += msg.inputTranscript;
              setUserLiveText(userDraftRef.current);
            }

            if (msg.outputTranscript) {
              if (userDraftRef.current.trim()) {
                transcriptLogRef.current.push({
                  role: 'user',
                  text: userDraftRef.current.trim(),
                });
                userDraftRef.current = '';
              }
              assistantDraftRef.current += msg.outputTranscript;
              setAssistantLiveText(assistantDraftRef.current);
            }

            if (msg.audio) {
              playPcmChunk(msg.audio);
            }

            if (msg.turnComplete) {
              if (assistantDraftRef.current.trim()) {
                transcriptLogRef.current.push({
                  role: 'assistant',
                  text: assistantDraftRef.current.trim(),
                });
                assistantDraftRef.current = '';
              }
            }
          } catch {
            // ignore
          }
        };

        ws.onerror = () => {
          if (!cancelled) {
            setErrorMessage('تعذر الاتصال بخدمة المحادثة الصوتية المباشرة.');
            setStatus('error');
          }
        };

        ws.onclose = () => {
          if (!cancelled) {
            setStatus((prev) => (prev === 'error' ? 'error' : 'listening'));
          }
        };
      } catch (err: unknown) {
        if (!cancelled) {
          const message =
            err instanceof Error
              ? err.message
              : 'تعذر تشغيل الميكروفون للمحادثة الصوتية.';
          setErrorMessage(message);
          setStatus('error');
        }
      }
    };

    start();

    return () => {
      cancelled = true;
      cleanup();
    };
  }, [open, cleanup, playPcmChunk, stopPlayback]);

  if (!open) return null;

  const collectTranscript = () => {
    const finalTranscript = [...transcriptLogRef.current];
    if (userDraftRef.current.trim()) {
      finalTranscript.push({ role: 'user', text: userDraftRef.current.trim() });
    }
    if (assistantDraftRef.current.trim()) {
      finalTranscript.push({
        role: 'assistant',
        text: assistantDraftRef.current.trim(),
      });
    }
    return finalTranscript;
  };

  const handleEndCall = (pendingText?: string) => {
    const transcript = collectTranscript();
    cleanup();
    onClose(transcript, pendingText);
  };

  const handleSubmitTyped = (e: FormEvent) => {
    e.preventDefault();
    const text = typedQuery.trim();
    if (!text) return;
    handleEndCall(text);
  };

  const toggleMute = () => {
    const next = !isMuted;
    setIsMuted(next);
    isMutedRef.current = next;
    setStatus(
      next
        ? 'muted'
        : activeSourcesRef.current.size > 0
          ? 'speaking'
          : 'listening'
    );
    if (next) setAudioLevel(0);
  };

  const orbScale = 1 + audioLevel * 0.14;

  const statusText =
    status === 'connecting'
      ? 'Connecting...'
      : status === 'speaking'
        ? 'Cat Ai يتحدث...'
        : status === 'muted'
          ? 'الميكروفون مكتوم'
          : status === 'error'
            ? ''
            : '';

  return (
    <div
      dir="rtl"
      role="dialog"
      aria-modal="true"
      aria-label="المحادثة الصوتية الحية مع Cat Ai"
      className="fixed inset-0 z-50 flex flex-col items-center justify-between bg-black text-white px-4 py-6 select-none"
    >
      {/* Top quiet spacer (Share banner appears above automatically on screenshot/share) */}
      <div className="w-full max-w-md h-10 flex items-center justify-center">
        {statusText && (
          <span className="text-xs text-neutral-500 tracking-wide">
            {statusText}
          </span>
        )}
      </div>

      {/* Center: Rotating Black Swirling Orb (ChatGPT Voice style, Obsidian Black) */}
      <div className="flex flex-col items-center justify-center gap-8 max-w-md w-full text-center">
        <div
          className="relative w-56 h-56 sm:w-64 sm:h-64 rounded-full transition-transform duration-150 ease-out"
          style={{ transform: `scale(${orbScale})` }}
        >
          {/* Outer faint edge ring so the black sphere reads sharply against pure black */}
          <div className="relative w-full h-full rounded-full overflow-hidden bg-[#050506] ring-1 ring-white/15 shadow-[0_0_70px_rgba(255,255,255,0.08)]">
            {/* Rotating obsidian-cloud swirl layer 1 */}
            <div
              className="black-orb-swirl absolute -inset-12 rounded-full opacity-95"
              style={{
                background:
                  'conic-gradient(from 0deg, #020203 0deg, #1c1c21 68deg, #040405 132deg, #3b3b44 196deg, #070709 262deg, #27272e 320deg, #020203 360deg)',
                filter: 'blur(22px)',
              }}
            />

            {/* Counter-rotating subtle silver/charcoal cloud drift layer 2 */}
            <div
              className="black-orb-swirl-slow absolute -inset-10 rounded-full opacity-80"
              style={{
                background:
                  'radial-gradient(ellipse at 32% 30%, rgba(161,161,170,0.28) 0%, rgba(24,24,27,0.08) 42%, rgba(0,0,0,0) 70%), radial-gradient(ellipse at 70% 72%, rgba(113,113,122,0.24) 0%, rgba(0,0,0,0) 60%)',
                filter: 'blur(18px)',
              }}
            />

            {/* Inner dark spherical shading */}
            <div
              className="absolute inset-0 rounded-full pointer-events-none"
              style={{
                background:
                  'radial-gradient(circle at 38% 32%, rgba(255,255,255,0.10) 0%, rgba(10,10,12,0.25) 48%, rgba(0,0,0,0.88) 100%)',
              }}
            />
          </div>
        </div>

        {/* Live Transcript / Error area */}
        <div className="min-h-[56px] px-4 space-y-1.5">
          {errorMessage ? (
            <p className="text-sm text-red-400">{errorMessage}</p>
          ) : (
            <>
              {userLiveText && (
                <p className="text-xs text-neutral-500 line-clamp-2" dir="auto">
                  {userLiveText}
                </p>
              )}
              {assistantLiveText && (
                <p
                  className="text-sm text-neutral-200 leading-relaxed line-clamp-3"
                  dir="auto"
                >
                  {assistantLiveText}
                </p>
              )}
            </>
          )}
        </div>
      </div>

      {/* Bottom ChatGPT Voice Dock matching attached screenshot layout */}
      <div
        dir="ltr"
        className="w-full max-w-[440px] flex items-center gap-2.5 pb-2"
      >
        {/* Crisp White Close Circle (X) on the left */}
        <button
          type="button"
          onClick={() => handleEndCall()}
          aria-label="إغلاق المحادثة الصوتية"
          className="w-12 h-12 rounded-full bg-white text-black hover:bg-neutral-200 transition-colors flex items-center justify-center shrink-0 cursor-pointer"
        >
          <X className="w-5 h-5 stroke-[2.2]" />
        </button>

        {/* Dark Mute / Unmute Mic Circle */}
        <button
          type="button"
          onClick={toggleMute}
          aria-label={isMuted ? 'إلغاء كتم الميكروفون' : 'كتم الميكروفون'}
          className={`w-12 h-12 rounded-full flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
            isMuted
              ? 'bg-[#2A2A2E] text-red-400'
              : 'bg-[#1F1F22] text-white hover:bg-[#2A2A2E]'
          }`}
        >
          {isMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
        </button>

        {/* Rounded Ask Cat Ai Input Capsule with + button */}
        <form
          onSubmit={handleSubmitTyped}
          className="flex-1 h-12 rounded-full bg-[#1C1C1E] border border-white/10 px-3 flex items-center gap-2"
        >
          <input
            type="text"
            value={typedQuery}
            onChange={(e) => setTypedQuery(e.target.value)}
            dir="rtl"
            placeholder="اسأل Cat Ai"
            aria-label="اسأل Cat Ai كتابةً"
            className="flex-1 min-w-0 bg-transparent text-sm text-white placeholder:text-neutral-400 focus:outline-none text-right px-1"
          />

          <button
            type="button"
            onClick={onTriggerShare}
            aria-label="مشاركة المحادثة"
            title="مشاركة رابط الدردشة"
            className="w-8 h-8 rounded-full text-neutral-300 hover:text-white hover:bg-white/10 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
          >
            <Plus className="w-5 h-5" />
          </button>
        </form>
      </div>
    </div>
  );
}
