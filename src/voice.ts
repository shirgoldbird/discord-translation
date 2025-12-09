import { EndBehaviorType, VoiceReceiver } from '@discordjs/voice';
import { GuildMember, TextChannel, Snowflake } from 'discord.js';
import { pipeline } from 'node:stream';
import { OggLogicalBitstream, OpusHead } from 'prism-media/dist/opus';
import { transcribeAudio } from './deepl';
import { translateToMultipleLanguages } from './deepl';
import { getUserPreferences } from './preferences';
import { Readable } from 'stream';

interface RecordingState {
  active: boolean;
  audioChunks: Buffer[];
}

const recordingStates = new Map<Snowflake, RecordingState>();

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

  // Collect audio chunks
  const audioChunks: Buffer[] = [];
  const recordingState: RecordingState = { active: true, audioChunks: [] };
  recordingStates.set(userId, recordingState);

  // Collect audio data
  oggStream.on('data', (chunk: Buffer) => {
    if (recordingState.active) {
      audioChunks.push(chunk);
      recordingState.audioChunks.push(chunk);
    }
  });

  oggStream.on('end', async () => {
    recordingState.active = false;
    
    if (audioChunks.length === 0) {
      recordingStates.delete(userId);
      return;
    }

    try {
      // Combine all chunks into a single buffer
      const audioBuffer = Buffer.concat(audioChunks);
      const audioStream = Readable.from(audioBuffer);

      // Transcribe using DeepL Voice API
      console.log(`📝 Transcribing audio for ${member.displayName}...`);
      const transcript = await transcribeAudio(audioStream);
      
      if (!transcript || transcript.trim().length === 0) {
        console.log(`⚠️ No transcription for ${member.displayName}`);
        recordingStates.delete(userId);
        return;
      }

      console.log(`✅ Transcribed: "${transcript}"`);

      // Get user preferences
      const prefs = getUserPreferences(userId);
      if (!prefs?.transcriptionChannelId) {
        console.log(`⚠️ No transcription channel configured for ${member.displayName}`);
        recordingStates.delete(userId);
        return;
      }

      const channel = member.guild.channels.cache.get(
        prefs.transcriptionChannelId
      ) as TextChannel;

      if (!channel) {
        console.log(`⚠️ Transcription channel not found for ${member.displayName}`);
        recordingStates.delete(userId);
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
          recordingStates.delete(userId);
          return;
        }
      }

      // Format message with original and translations
      let messageContent = `**Original:** ${transcript}`;

      if (prefs?.languages && prefs.languages.length > 0) {
        console.log(`🌍 Translating to: ${prefs.languages.join(', ')}`);
        try {
          const translations = await translateToMultipleLanguages(
            transcript,
            prefs.languages
          );

          const translationLines = Object.entries(translations).map(
            ([lang, text]) => `**${lang.toUpperCase()}:** ${text}`
          );

          if (translationLines.length > 0) {
            messageContent += '\n\n' + translationLines.join('\n');
          }
        } catch (error) {
          console.error(`❌ Translation error for ${member.displayName}:`, error);
          messageContent += '\n\n*Translation failed*';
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
    } finally {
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

