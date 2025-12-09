import { EndBehaviorType, VoiceReceiver } from '@discordjs/voice';
import { GuildMember, TextChannel, Snowflake } from 'discord.js';
import { pipeline } from 'node:stream';
import { OggLogicalBitstream, OpusHead } from 'prism-media/dist/opus';
import { streamAudioToDeepL, VoiceStreamResult } from './deepl';
import { getUserPreferences } from './preferences';
import { Readable } from 'stream';

interface RecordingState {
  active: boolean;
  audioChunks: Buffer[];
  transcriptBuffer: string;
  translationsBuffer: Record<string, string>;
  lastMessageTime: number;
}

const recordingStates = new Map<Snowflake, RecordingState>();
const MESSAGE_BATCH_DELAY_MS = 2000; // Send messages every 2 seconds if receiving updates

export async function createListeningStream(
  receiver: VoiceReceiver,
  userId: string,
  member: GuildMember
): Promise<void> {
  const opusStream = receiver.subscribe(userId, {
    end: {
      behavior: EndBehaviorType.AfterInactivity,
      duration: 2000, // Wait 2 seconds after inactivity
    },
  });

  const oggStream = new OggLogicalBitstream({
    opusHead: new OpusHead({
      channelCount: 2,
      sampleRate: 48000,
    }),
    pageSizeControl: {
      maxPackets: 10,
    },
  });

  console.log(`🎤 Started recording ${member.displayName}`);

  // Get user preferences
  const prefs = getUserPreferences(userId);
  if (!prefs?.transcriptionChannelId) {
    console.log(`⚠️ No transcription channel configured for ${member.displayName}`);
    return;
  }

  const channel = member.guild.channels.cache.get(
    prefs.transcriptionChannelId
  ) as TextChannel;

  if (!channel) {
    console.log(`⚠️ Transcription channel not found for ${member.displayName}`);
    return;
  }

  // Get or create webhook for this user's channel
  let webhook = (await channel.fetchWebhooks()).find(
    (wh) => wh.name === 'Translation Bot'
  );

  if (!webhook) {
    try {
      webhook = await channel.createWebhook({
        name: 'Translation Bot',
        reason: 'Created for voice transcription',
      });
    } catch (error) {
      console.error(`❌ Failed to create webhook for ${member.displayName}:`, error);
      return;
    }
  }

  // Initialize recording state
  const recordingState: RecordingState = {
    active: true,
    audioChunks: [],
    transcriptBuffer: '',
    translationsBuffer: {},
    lastMessageTime: Date.now(),
  };
  recordingStates.set(userId, recordingState);

  // Collect audio data
  oggStream.on('data', (chunk: Buffer) => {
    if (recordingState.active) {
      recordingState.audioChunks.push(chunk);
    }
  });

  oggStream.on('end', async () => {
    recordingState.active = false;
    
    if (recordingState.audioChunks.length === 0) {
      recordingStates.delete(userId);
      return;
    }

    try {
      // Combine all chunks into a single buffer
      const audioBuffer = Buffer.concat(recordingState.audioChunks);
      const audioStream = Readable.from(audioBuffer);

      // Get source language (auto-detect) and target languages
      const sourceLang = 'auto'; // DeepL will auto-detect
      const targetLangs = prefs?.languages || [];

      console.log(`📝 Streaming audio to DeepL Voice API for ${member.displayName}...`);
      if (targetLangs.length > 0) {
        console.log(`🌍 Will translate to: ${targetLangs.join(', ')}`);
      }

      // Stream audio and receive transcriptions/translations in real-time
      const result = await streamAudioToDeepL(
        audioStream,
        sourceLang,
        targetLangs,
        {
          onTranscript: (transcript: string) => {
            recordingState.transcriptBuffer += transcript + ' ';
            recordingState.lastMessageTime = Date.now();
          },
          onTranslation: (lang: string, text: string) => {
            recordingState.translationsBuffer[lang] = text;
            recordingState.lastMessageTime = Date.now();
          },
        }
      );

      // Clean up
      recordingStates.delete(userId);

      if (!result.transcript || result.transcript.trim().length === 0) {
        console.log(`⚠️ No transcription for ${member.displayName}`);
        return;
      }

      console.log(`✅ Transcribed: "${result.transcript.trim()}"`);

      // Format message with original and translations
      let messageContent = `**Original:** ${result.transcript.trim()}`;

      if (Object.keys(result.translations).length > 0) {
        const translationLines = Object.entries(result.translations).map(
          ([lang, text]) => `**${lang.toUpperCase()}:** ${text}`
        );

        if (translationLines.length > 0) {
          messageContent += '\n\n' + translationLines.join('\n');
        }
      }

      // Send via webhook
      await webhook.send({
        content: messageContent,
        username: member.displayName,
        avatarURL: member.displayAvatarURL(),
      });

      console.log(`✅ Posted transcription for ${member.displayName}`);
    } catch (error) {
      console.error(`❌ Error processing audio for ${member.displayName}:`, error);
      recordingStates.delete(userId);
    }
  });

  pipeline(opusStream, oggStream, (err: Error | null) => {
    if (err) {
      console.error(`❌ Pipeline error for ${member.displayName}:`, err);
      recordingStates.delete(userId);
    }
  });
}
