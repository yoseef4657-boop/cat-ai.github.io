import dotenv from 'dotenv';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import {
  GoogleGenAI,
  Modality,
  ThinkingLevel,
  type Content,
  type LiveServerMessage,
  type Part,
} from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
]);
const MAX_BASE64_LENGTH = 7 * 1024 * 1024; // ~5MB binary

// Shared module-scope clients (reuse HTTP keep-alive pools for lower latency)
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const liveAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

interface IncomingAttachment {
  name?: string;
  mimeType?: string;
  data?: string;
  textContent?: string;
}

interface IncomingMessage {
  role: 'user' | 'assistant';
  content: string;
  attachments?: IncomingAttachment[];
}

interface ChatRequestBody {
  messages?: IncomingMessage[];
  systemPrompt?: string;
}

interface GroundingSource {
  title: string;
  url: string;
}

function isSafeHttpUrl(raw?: string): raw is string {
  if (!raw) return false;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function buildGeminiContents(messages: IncomingMessage[]): Content[] {
  return messages.map((msg) => {
    const parts: Part[] = [];
    const textChunks: string[] = [];

    if (typeof msg.content === 'string' && msg.content.trim().length > 0) {
      textChunks.push(msg.content);
    }

    if (Array.isArray(msg.attachments)) {
      for (const att of msg.attachments) {
        if (!att || typeof att !== 'object') continue;
        if (
          typeof att.mimeType === 'string' &&
          ALLOWED_IMAGE_MIME_TYPES.has(att.mimeType) &&
          typeof att.data === 'string' &&
          att.data.length > 0 &&
          att.data.length <= MAX_BASE64_LENGTH
        ) {
          parts.push({
            inlineData: {
              mimeType: att.mimeType,
              data: att.data,
            },
          });
        } else if (
          typeof att.textContent === 'string' &&
          att.textContent.trim().length > 0
        ) {
          const safeName =
            typeof att.name === 'string' ? att.name.slice(0, 120) : 'attachment';
          textChunks.push(
            `\n[مرفق ملف: ${safeName}]\n\`\`\`\n${att.textContent.slice(0, 30000)}\n\`\`\``
          );
        }
      }
    }

    const combinedText = textChunks.join('\n').trim();
    if (combinedText.length > 0 || parts.length === 0) {
      parts.push({ text: combinedText || ' ' });
    }

    return {
      role: msg.role === 'assistant' ? 'model' : 'user',
      parts,
    };
  });
}

function safeSendWs(ws: WebSocket, payload: Record<string, unknown>) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

async function createServer() {
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, brand: 'Cat Ai', model: 'gemini-4-hydrogen', search: true });
  });

  app.post('/api/chat', async (req: Request, res: Response) => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      res.status(500).json({
        error: 'مفتاح GEMINI_API_KEY غير متوفر. يرجى إعداده في لوحة Secrets.',
      });
      return;
    }

    const body = (req.body ?? {}) as ChatRequestBody;
    if (!Array.isArray(body.messages) || body.messages.length === 0) {
      res.status(400).json({ error: 'يجب إرسال رسالة واحدة على الأقل.' });
      return;
    }

    const sanitizedMessages = body.messages
      .filter(
        (m): m is IncomingMessage =>
          Boolean(m) &&
          (m.role === 'user' || m.role === 'assistant') &&
          typeof m.content === 'string'
      )
      .slice(-24);

    if (sanitizedMessages.length === 0) {
      res.status(400).json({ error: 'تنسيق الرسائل غير صالح.' });
      return;
    }

    const defaultSystemInstruction =
      'أنت Cat Ai، مساعد ذكاء اصطناعي سريع ودقيق. يمكنك البحث في الويب تلقائياً عند الحاجة لمعلومات حديثة أو حقائق متحقق منها. أجب مباشرة وباختصار منظم بصيغة Markdown وبنفس لغة المستخدم.';

    const userCustomInstruction =
      typeof body.systemPrompt === 'string' && body.systemPrompt.trim().length > 0
        ? `${defaultSystemInstruction}\n\nتوجيهات المستخدم:\n${body.systemPrompt.trim().slice(0, 1200)}`
        : defaultSystemInstruction;

    let clientClosed = false;
    req.on('close', () => {
      clientClosed = true;
    });

    try {
      const contents = buildGeminiContents(sanitizedMessages);

      // Use ThinkingLevel.LOW for much faster first-token latency + Google Search grounding
      const stream = await ai.models.generateContentStream({
        model: 'gemini-4-hydrogen',
        contents,
        config: {
          systemInstruction: userCustomInstruction,
          thinkingConfig: {
            thinkingLevel: ThinkingLevel.LOW,
          },
          tools: [{ googleSearch: {} }],
        },
      });

      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.flushHeaders?.();

      const seenUrls = new Set<string>();
      const collectedSources: GroundingSource[] = [];

      for await (const chunk of stream) {
        if (clientClosed) break;

        const chunkText = chunk.text;
        if (chunkText) {
          res.write(`data: ${JSON.stringify({ text: chunkText })}\n\n`);
        }

        // Collect real web search grounding sources when provided
        const groundingChunks =
          chunk.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
        for (const gChunk of groundingChunks) {
          const uri = gChunk?.web?.uri;
          if (isSafeHttpUrl(uri) && !seenUrls.has(uri)) {
            seenUrls.add(uri);
            collectedSources.push({
              title: gChunk.web?.title || new URL(uri).hostname.replace(/^www\./, ''),
              url: uri,
            });
          }
        }
      }

      if (!clientClosed) {
        if (collectedSources.length > 0) {
          res.write(
            `data: ${JSON.stringify({ sources: collectedSources.slice(0, 6) })}\n\n`
          );
        }
        res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
        res.end();
      }
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : 'حدث خطأ أثناء الاتصال بنموذج الذكاء الاصطناعي.';
      if (!res.headersSent) {
        res.status(500).json({ error: message });
      } else if (!clientClosed) {
        res.write(`data: ${JSON.stringify({ error: message })}\n\n`);
        res.end();
      }
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    try {
      const parsedUrl = new URL(
        request.url || '/',
        `http://${request.headers.host || 'localhost'}`
      );
      if (parsedUrl.pathname === '/live') {
        wss.handleUpgrade(request, socket, head, (ws) => {
          wss.emit('connection', ws, request);
        });
      }
    } catch {
      socket.destroy();
    }
  });

  wss.on('connection', async (clientWs) => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      safeSendWs(clientWs, {
        error: 'مفتاح GEMINI_API_KEY غير متوفر. يرجى إعداده في لوحة Secrets.',
      });
      clientWs.close();
      return;
    }

    let closedByClient = false;
    let sessionPromise: ReturnType<typeof liveAi.live.connect> | null = null;

    try {
      sessionPromise = liveAi.live.connect({
        model: 'gemini-4-live',
        config: {
          responseModalities: [Modality.AUDIO],
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: 'Zephyr' },
            },
          },
          systemInstruction:
            'أنت Cat Ai، مساعد صوتي ذكي وسريع وودود. أجب بإيجاز ووضوح وباللغة التي يتحدث بها المستخدم (العربية أو الإنجليزية) بأسلوب محادثة صوتية طبيعية.',
        },
        callbacks: {
          onopen: () => {
            safeSendWs(clientWs, { status: 'connected' });
          },
          onmessage: (message: LiveServerMessage) => {
            if (closedByClient) return;
            const content = message.serverContent;

            if (content?.inputTranscription?.text) {
              safeSendWs(clientWs, {
                inputTranscript: content.inputTranscription.text,
              });
            }

            if (content?.outputTranscription?.text) {
              safeSendWs(clientWs, {
                outputTranscript: content.outputTranscription.text,
              });
            }

            for (const part of content?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                safeSendWs(clientWs, { audio: part.inlineData.data });
              }
            }

            if (content?.interrupted) {
              safeSendWs(clientWs, { interrupted: true });
            }

            if (content?.turnComplete) {
              safeSendWs(clientWs, { turnComplete: true });
            }
          },
          onerror: (err: unknown) => {
            const msg =
              err instanceof Error
                ? err.message
                : 'حدث خطأ في الاتصال بالمحادثة الصوتية.';
            safeSendWs(clientWs, { error: msg });
          },
          onclose: () => {
            if (!closedByClient) {
              safeSendWs(clientWs, { status: 'closed' });
              if (clientWs.readyState === WebSocket.OPEN) {
                clientWs.close();
              }
            }
          },
        },
      });

      const activeSession = await sessionPromise;
      if (closedByClient) {
        activeSession.close();
        return;
      }

      clientWs.on('message', (raw) => {
        try {
          const parsed = JSON.parse(raw.toString()) as {
            audio?: string;
            text?: string;
          };
          if (typeof parsed.audio === 'string' && parsed.audio.length > 0) {
            activeSession.sendRealtimeInput({
              audio: {
                data: parsed.audio,
                mimeType: 'audio/pcm;rate=16000',
              },
            });
          } else if (typeof parsed.text === 'string' && parsed.text.trim()) {
            activeSession.sendRealtimeInput({
              text: parsed.text.trim().slice(0, 1000),
            });
          }
        } catch {
          // Ignore malformed client packets
        }
      });
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : 'تعذر بدء جلسة المحادثة الصوتية المباشرة.';
      safeSendWs(clientWs, { error: message });
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.close();
      }
    }

    clientWs.on('close', () => {
      closedByClient = true;
      sessionPromise
        ?.then((session) => {
          try {
            session.close();
          } catch {
            // already closed
          }
        })
        .catch(() => {
          // ignored
        });
    });
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Cat Ai server listening on http://localhost:${PORT}`);
  });
}

createServer();
