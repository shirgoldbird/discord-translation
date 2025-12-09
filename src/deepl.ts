import { config } from './config';
import WebSocket from 'ws';
import { EventEmitter } from 'events';

export interface VoiceStreamResult {
  transcript: string;
  translations: Record<string, string>;
}

export interface VoiceStreamCallbacks {
  onTranscript?: (transcript: string) => void;
  onTranslation?: (lang: string, text: string) => void;
  onComplete?: (result: VoiceStreamResult) => void;
  onError?: (error: Error) => void;
}

/**
 * Request a streaming URL and token from DeepL Voice API
 * Step 1 of the two-step flow
 */
async function requestStream(
  sourceLang: string,
  targetLangs: string[]
): Promise<{ streamingUrl: string; token: string }> {
  // Use v3 endpoint for Voice API (Pro subscription required)
  const apiEndpoint = `${config.deeplApiEndpoint}/v3/voice/realtime`;

  // Build request body - limit to 5 target languages (API constraint)
  const limitedTargetLangs = targetLangs.slice(0, 5).map(lang => lang.toUpperCase());
  
  const requestBody: any = {
    target_langs: limitedTargetLangs,
    audio_format: {
      type: 'opus',
      container: 'ogg',
    },
  };

  // Only include source_lang if not auto-detect
  if (sourceLang && sourceLang.toLowerCase() !== 'auto') {
    requestBody.source_lang = sourceLang.toUpperCase();
  }

  const response = await fetch(apiEndpoint, {
    method: 'POST',
    headers: {
      'Authorization': `DeepL-Auth-Key ${config.deeplApiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(requestBody),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`DeepL Voice API error: ${response.status} - ${errorText}`);
  }

  const data = await response.json() as { streaming_url: string; token: string };
  return {
    streamingUrl: data.streaming_url,
    token: data.token,
  };
}

/**
 * Stream audio to DeepL Voice API and receive transcriptions/translations in real-time
 * Uses WebSocket for real-time streaming
 */
export async function streamAudioToDeepL(
  audioStream: NodeJS.ReadableStream,
  sourceLang: string,
  targetLangs: string[],
  callbacks: VoiceStreamCallbacks = {}
): Promise<VoiceStreamResult> {
  return new Promise(async (resolve, reject) => {
    try {
      // Step 1: Request streaming URL and token
      const { streamingUrl, token } = await requestStream(sourceLang, targetLangs);
      
      // Step 2: Connect WebSocket
      const wsUrl = `${streamingUrl}?token=${token}`;
      const ws = new WebSocket(wsUrl);

      const result: VoiceStreamResult = {
        transcript: '',
        translations: {},
      };

      let isComplete = false;
      let audioChunks: Buffer[] = [];
      let lastSendTime = Date.now();
      const CHUNK_INTERVAL_MS = 200; // Send chunks every 200ms for low latency

      // Handle WebSocket messages
      ws.on('message', (data: Buffer) => {
        try {
          const message = JSON.parse(data.toString());
          
          // Handle different message types based on DeepL Voice API format
          // The exact format may vary - adjust based on actual API responses
          if (message.type === 'transcription' || message.event === 'transcription') {
            const transcript = message.text || message.transcript || '';
            if (transcript) {
              result.transcript += transcript + ' ';
              callbacks.onTranscript?.(transcript);
            }
          } else if (message.type === 'translation' || message.event === 'translation') {
            const lang = (message.target_lang || message.lang || '').toLowerCase();
            const text = message.text || message.translation || '';
            if (lang && text) {
              result.translations[lang] = text;
              callbacks.onTranslation?.(lang, text);
            }
          } else if (message.type === 'session_start' || message.event === 'session_start') {
            console.log('✅ DeepL Voice session started');
          } else if (message.type === 'session_end' || message.event === 'session_end') {
            isComplete = true;
            ws.close();
          } else if (message.type === 'error' || message.event === 'error') {
            throw new Error(`DeepL Voice API error: ${message.message || message.error || 'Unknown error'}`);
          } else {
            // Log unknown message types for debugging
            console.log('Unknown DeepL message type:', message.type || message.event, message);
          }
        } catch (error) {
          console.error('Error parsing WebSocket message:', error);
        }
      });

      ws.on('error', (error) => {
        if (!isComplete) {
          callbacks.onError?.(error);
          reject(error);
        }
      });

      ws.on('close', () => {
        if (!isComplete) {
          // Send any remaining audio chunks
          if (audioChunks.length > 0) {
            const finalChunk = Buffer.concat(audioChunks);
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({
                type: 'audio',
                data: finalChunk.toString('base64'),
              }));
            }
          }
          
          // Send end of stream
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'end_of_stream' }));
          }
        }
        
        // Clean up result
        result.transcript = result.transcript.trim();
        callbacks.onComplete?.(result);
        resolve(result);
      });

      // Wait for WebSocket to open
      await new Promise<void>((resolve, reject) => {
        ws.on('open', () => {
          console.log('✅ Connected to DeepL Voice API');
          resolve();
        });
        ws.on('error', reject);
        setTimeout(() => reject(new Error('WebSocket connection timeout')), 10000);
      });

      // Stream audio chunks
      // DeepL Voice API expects audio chunks to be sent as JSON messages
      // Format may be: { type: 'audio', data: base64 } or binary data
      audioStream.on('data', (chunk: Buffer) => {
        audioChunks.push(chunk);
        
        // Send chunks periodically for low latency (recommended: 50-250ms)
        const now = Date.now();
        if (now - lastSendTime >= CHUNK_INTERVAL_MS) {
          if (audioChunks.length > 0 && ws.readyState === WebSocket.OPEN) {
            const chunkToSend = Buffer.concat(audioChunks);
            audioChunks = [];
            
            // Send as JSON with base64-encoded audio data
            // Adjust format based on actual DeepL API requirements
            ws.send(JSON.stringify({
              type: 'audio',
              data: chunkToSend.toString('base64'),
            }));
            
            lastSendTime = now;
          }
        }
      });

      audioStream.on('end', () => {
        // Send remaining chunks
        if (audioChunks.length > 0 && ws.readyState === WebSocket.OPEN) {
          const finalChunk = Buffer.concat(audioChunks);
          ws.send(JSON.stringify({
            type: 'audio',
            data: finalChunk.toString('base64'),
          }));
        }
        
        // Signal end of stream
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'end_of_stream' }));
          // Wait a bit for final responses before closing
          setTimeout(() => {
            if (!isComplete) {
              isComplete = true;
              ws.close();
            }
          }, 1000);
        }
      });

      audioStream.on('error', (error) => {
        callbacks.onError?.(error);
        ws.close();
        reject(error);
      });

    } catch (error) {
      callbacks.onError?.(error as Error);
      reject(error);
    }
  });
}

/**
 * Legacy function for backward compatibility - now uses the new Voice API
 * This combines transcription and translation in one call
 */
export async function transcribeAndTranslateAudio(
  audioStream: NodeJS.ReadableStream,
  sourceLang: string,
  targetLangs: string[]
): Promise<VoiceStreamResult> {
  return streamAudioToDeepL(audioStream, sourceLang, targetLangs);
}
