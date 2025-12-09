import { Client, GatewayIntentBits, TextChannel, GuildMember, AutocompleteInteraction, MessageFlags } from 'discord.js';
import {
  joinVoiceChannel,
  VoiceConnection,
  VoiceConnectionStatus,
  entersState,
  DiscordGatewayAdapterCreator,
} from '@discordjs/voice';
import { config } from './config';
import { commands, handleCommand, handleAutocomplete } from './commands';
import { createListeningStream } from './voice';
import { loadPreferences, getUserPreferences } from './preferences';

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.GuildVoiceStates,
    GatewayIntentBits.MessageContent,
  ],
});

// Track active connections per guild
const connections = new Map<string, VoiceConnection>();
const recordingUsers = new Set<string>();

client.once('ready', async () => {
  console.log(`✅ Bot is ready! Logged in as ${client.user?.tag}`);
  await loadPreferences();

  // Register commands based on configuration
  try {
    if (config.commandRegistrationType === 'global') {
      // Register globally (for production - can take up to 1 hour to appear)
      let application = client.application;
      if (!application) {
        await client.application?.fetch();
        application = client.application;
      }
      
      if (!application) {
        console.error('❌ Could not access application. Make sure the bot is properly authenticated.');
        return;
      }
      
      await application.commands.set(commands);
      console.log('✅ Commands registered globally (production mode).');
      console.log('⚠️  Note: Global commands can take up to 1 hour to appear in Discord.');
    } else {
      // Register per-guild (for testing - appears immediately with helper text)
      const guilds = client.guilds.cache;
      if (guilds.size > 0) {
        console.log(`📝 Registering commands for ${guilds.size} guild(s) (testing mode)...`);
        for (const [guildId, guild] of guilds) {
          try {
            await guild.commands.set(commands);
            console.log(`   ✅ ${guild.name}`);
          } catch (error) {
            console.error(`   ❌ ${guild.name}:`, error);
          }
        }
        console.log('✅ Commands registered! They should appear immediately in Discord.');
      } else {
        console.log('⚠️  Bot is not in any guilds yet. Invite the bot to a server to register commands.');
      }
    }
  } catch (error) {
    console.error('❌ Failed to register commands:', error);
  }
});

client.on('interactionCreate', async (interaction) => {
  if (interaction.isChatInputCommand()) {
    if (interaction.commandName === 'join') {
      await handleJoinCommand(interaction);
    } else if (interaction.commandName === 'leave') {
      await handleLeaveCommand(interaction);
    } else {
      await handleCommand(interaction);
    }
  } else if (interaction.isAutocomplete()) {
    await handleAutocomplete(interaction);
  }
});

async function handleJoinCommand(interaction: any) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  if (!interaction.member || !(interaction.member instanceof GuildMember)) {
    await interaction.followUp({ content: '❌ Invalid member.' });
    return;
  }

  const member = interaction.member as GuildMember;
  const voiceChannel = member.voice.channel;

  if (!voiceChannel) {
    await interaction.followUp({
      content: '❌ You must be in a voice channel to use this command.',
    });
    return;
  }

  // Check if user has configured a transcription channel
  const prefs = getUserPreferences(interaction.user.id);
  if (!prefs?.transcriptionChannelId) {
    await interaction.followUp({
      content:
        '❌ Please set a transcription channel first using `/set-channel`.',
    });
    return;
  }

  // Check if already connected
  const existingConnection = connections.get(interaction.guildId);
  if (existingConnection) {
    await interaction.followUp({
      content: '✅ Bot is already connected. Listening for speech...',
    });
    return;
  }

  // Join voice channel
  try {
    const connection = joinVoiceChannel({
      channelId: voiceChannel.id,
      guildId: interaction.guildId,
      adapterCreator: interaction.guild.voiceAdapterCreator as DiscordGatewayAdapterCreator,
      selfDeaf: false,
      selfMute: true,
    });

    connections.set(interaction.guildId, connection);

    await entersState(connection, VoiceConnectionStatus.Ready, 20_000);

    // Set up receiver
    const receiver = connection.receiver;

    receiver.speaking.on('start', (userId) => {
      if (recordingUsers.has(userId)) {
        return; // Already recording this user
      }

      const speakingMember = interaction.guild.members.cache.get(userId);
      if (!speakingMember || !(speakingMember instanceof GuildMember)) {
        return;
      }

      // Only record users who have configured preferences
      const userPrefs = getUserPreferences(userId);
      if (!userPrefs || !userPrefs.transcriptionChannelId) {
        return;
      }

      recordingUsers.add(userId);
      createListeningStream(receiver, userId, speakingMember);
    });

    await interaction.followUp({
      content: `✅ Joined ${voiceChannel.name}! Listening for speech from users who have configured their preferences.`,
    });
  } catch (error) {
    console.error('❌ Failed to join voice channel:', error);
    await interaction.followUp({
      content: '❌ Failed to join voice channel. Please try again.',
    });
  }
}

async function handleLeaveCommand(interaction: any) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const connection = connections.get(interaction.guildId);
  if (!connection) {
    await interaction.followUp({
      content: '❌ Bot is not connected to any voice channel.',
    });
    return;
  }

  connection.destroy();
  connections.delete(interaction.guildId);
  recordingUsers.clear();

  await interaction.followUp({ content: '✅ Left the voice channel.' });
}

client.on('error', (error) => {
  console.error('❌ Discord client error:', error);
});

// Graceful shutdown
process.on('SIGINT', () => {
  console.log('\n🛑 Shutting down...');
  connections.forEach((connection) => connection.destroy());
  client.destroy();
  process.exit(0);
});

process.on('SIGTERM', () => {
  console.log('\n🛑 Shutting down...');
  connections.forEach((connection) => connection.destroy());
  client.destroy();
  process.exit(0);
});

client.login(config.discordToken);

