import { config } from './config';
import { Readable } from 'stream';
import FormData from 'form-data';

/**
 * Transcribe audio using DeepL Voice API
 * Note: DeepL Voice API endpoint may vary - adjust based on your API plan
 */
export async function transcribeAudio(audioStream: Readable): Promise<string> {
  return new Promise(async (resolve, reject) => {
    try {
      const formData = new FormData();
      
      // Convert Readable stream to buffer for FormData
      const chunks: Buffer[] = [];
      for await (const chunk of audioStream) {
        chunks.push(chunk);
      }
      const audioBuffer = Buffer.concat(chunks);
      
      formData.append('audio', audioBuffer, {
        filename: 'audio.ogg',
        contentType: 'audio/ogg',
      });
      
      // Add language detection if needed
      formData.append('source_lang', 'auto');
      
      // Use endpoint from config (defaults to pro)
      // Free endpoint: https://api-free.deepl.com
      const apiEndpoint = `${config.deeplApiEndpoint}/v2/voice/transcribe`;

      const response = await fetch(apiEndpoint, {
        method: 'POST',
        headers: {
          'Authorization': `DeepL-Auth-Key ${config.deeplApiKey}`,
          ...formData.getHeaders(),
        },
        body: formData as any,
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`DeepL Voice API error: ${response.status} - ${errorText}`);
      }

      const data = await response.json() as any;
      const transcript = data.text || data.transcript || data.result?.text || '';
      resolve(transcript);
    } catch (error) {
      reject(error);
    }
  });
}

/**
 * Translate text using DeepL Translation API
 */
export async function translateText(text: string, targetLang: string, sourceLang?: string): Promise<string> {
  const params = new URLSearchParams();
  params.append('text', text);
  params.append('target_lang', targetLang.toUpperCase());
  if (sourceLang && sourceLang !== 'auto') {
    params.append('source_lang', sourceLang.toUpperCase());
  }

  // Use endpoint from config (defaults to pro)
  // Free endpoint: https://api-free.deepl.com
  const apiEndpoint = `${config.deeplApiEndpoint}/v2/translate`;

  const response = await fetch(apiEndpoint, {
    method: 'POST',
    headers: {
      'Authorization': `DeepL-Auth-Key ${config.deeplApiKey}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: params.toString(),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`DeepL Translation API error: ${response.status} - ${errorText}`);
  }

  const data = await response.json() as { translations?: Array<{ text: string }> };
  return data.translations?.[0]?.text || text;
}

/**
 * Translate text to multiple languages
 * DeepL API requires separate requests for each target language
 */
export async function translateToMultipleLanguages(
  text: string,
  targetLanguages: string[],
  sourceLang?: string
): Promise<Record<string, string>> {
  const translations: Record<string, string> = {};
  
  // Make parallel requests for all target languages
  const promises = targetLanguages.map(async (lang) => {
    try {
      const translated = await translateText(text, lang, sourceLang);
      return { lang, translated };
    } catch (error) {
      console.error(`Failed to translate to ${lang}:`, error);
      return { lang, translated: null };
    }
  });

  const results = await Promise.all(promises);
  
  results.forEach(({ lang, translated }) => {
    if (translated) {
      translations[lang.toLowerCase()] = translated;
    }
  });

  return translations;
}

