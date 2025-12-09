import {
  SlashCommandBuilder,
  ChatInputCommandInteraction,
  AutocompleteInteraction,
  PermissionFlagsBits,
  MessageFlags,
} from 'discord.js';
import {
  addLanguage,
  removeLanguage,
  getUserPreferences,
  setTranscriptionChannel,
  loadPreferences,
} from './preferences';

// Supported languages for DeepL (common ones)
const SUPPORTED_LANGUAGES = [
  { code: 'bg', name: 'Bulgarian' },
  { code: 'cs', name: 'Czech' },
  { code: 'da', name: 'Danish' },
  { code: 'de', name: 'German' },
  { code: 'el', name: 'Greek' },
  { code: 'en', name: 'English' },
  { code: 'es', name: 'Spanish' },
  { code: 'et', name: 'Estonian' },
  { code: 'fi', name: 'Finnish' },
  { code: 'fr', name: 'French' },
  { code: 'hu', name: 'Hungarian' },
  { code: 'id', name: 'Indonesian' },
  { code: 'it', name: 'Italian' },
  { code: 'ja', name: 'Japanese' },
  { code: 'ko', name: 'Korean' },
  { code: 'lt', name: 'Lithuanian' },
  { code: 'lv', name: 'Latvian' },
  { code: 'nb', name: 'Norwegian' },
  { code: 'nl', name: 'Dutch' },
  { code: 'pl', name: 'Polish' },
  { code: 'pt', name: 'Portuguese' },
  { code: 'ro', name: 'Romanian' },
  { code: 'ru', name: 'Russian' },
  { code: 'sk', name: 'Slovak' },
  { code: 'sl', name: 'Slovenian' },
  { code: 'sv', name: 'Swedish' },
  { code: 'tr', name: 'Turkish' },
  { code: 'uk', name: 'Ukrainian' },
  { code: 'zh', name: 'Chinese' },
];

export const commands = [
  new SlashCommandBuilder()
    .setName('add-language')
    .setDescription('Add a target language for translations')
    .addStringOption((option) =>
      option
        .setName('language')
        .setDescription('Language code (e.g., en, es, fr, de)')
        .setRequired(true)
        .setAutocomplete(true)
    )
    .toJSON(),

  new SlashCommandBuilder()
    .setName('remove-language')
    .setDescription('Remove a target language')
    .addStringOption((option) =>
      option
        .setName('language')
        .setDescription('Language code to remove')
        .setRequired(true)
        .setAutocomplete(true)
    )
    .toJSON(),

  new SlashCommandBuilder()
    .setName('list-languages')
    .setDescription('Show your configured translation languages')
    .toJSON(),

  new SlashCommandBuilder()
    .setName('set-channel')
    .setDescription('Set the channel where transcriptions will be posted')
    .addChannelOption((option) =>
      option
        .setName('channel')
        .setDescription('Text channel for transcriptions')
        .setRequired(true)
    )
    .toJSON(),

  new SlashCommandBuilder()
    .setName('join')
    .setDescription('Join your current voice channel to start transcribing')
    .toJSON(),

  new SlashCommandBuilder()
    .setName('leave')
    .setDescription('Leave the voice channel and stop transcribing')
    .toJSON(),
];

export async function handleCommand(interaction: ChatInputCommandInteraction) {
  await loadPreferences();

  switch (interaction.commandName) {
    case 'add-language': {
      const language = interaction.options.getString('language', true).toLowerCase();
      const langInfo = SUPPORTED_LANGUAGES.find((l) => l.code === language);

      if (!langInfo) {
        await interaction.reply({
          content: `❌ Invalid language code. Use /list-languages to see supported languages.`,
          flags: MessageFlags.Ephemeral,
        });
        return;
      }

      addLanguage(interaction.user.id, language);
      const prefs = getUserPreferences(interaction.user.id);

      await interaction.reply({
        content: `✅ Added **${langInfo.name}** (${language}). Your languages: ${prefs?.languages.join(', ') || 'none'}`,
        flags: MessageFlags.Ephemeral,
      });
      break;
    }

    case 'remove-language': {
      const language = interaction.options.getString('language', true).toLowerCase();
      const prefs = getUserPreferences(interaction.user.id);

      if (!prefs?.languages.includes(language)) {
        await interaction.reply({
          content: `❌ Language ${language} is not in your list.`,
          flags: MessageFlags.Ephemeral,
        });
        return;
      }

      removeLanguage(interaction.user.id, language);
      const updatedPrefs = getUserPreferences(interaction.user.id);

      await interaction.reply({
        content: `✅ Removed ${language}. Your languages: ${updatedPrefs?.languages.join(', ') || 'none'}`,
        flags: MessageFlags.Ephemeral,
      });
      break;
    }

    case 'list-languages': {
      const prefs = getUserPreferences(interaction.user.id);
      const languages = prefs?.languages || [];

      if (languages.length === 0) {
        await interaction.reply({
          content: `📝 You have no languages configured. Use /add-language to add one.`,
          flags: MessageFlags.Ephemeral,
        });
        return;
      }

      const langNames = languages
        .map((code) => {
          const lang = SUPPORTED_LANGUAGES.find((l) => l.code === code);
          return lang ? `${lang.name} (${code})` : code;
        })
        .join(', ');

      await interaction.reply({
        content: `🌍 Your translation languages:\n${langNames}`,
        flags: MessageFlags.Ephemeral,
      });
      break;
    }

    case 'set-channel': {
      const channel = interaction.options.getChannel('channel', true);

      if (channel.type !== 0 && channel.type !== 5) { // 0 = GUILD_TEXT, 5 = GUILD_NEWS
        await interaction.reply({
          content: '❌ Please select a text channel.',
          flags: MessageFlags.Ephemeral,
        });
        return;
      }

      setTranscriptionChannel(interaction.user.id, channel.id);

      await interaction.reply({
        content: `✅ Transcription channel set to ${channel.toString()}`,
        flags: MessageFlags.Ephemeral,
      });
      break;
    }

    default:
      await interaction.reply({
        content: '❌ Unknown command',
        flags: MessageFlags.Ephemeral,
      });
  }
}

export async function handleAutocomplete(interaction: AutocompleteInteraction) {
  const focused = interaction.options.getFocused(true);
  
  if (focused.name === 'language') {
    const query = focused.value.toLowerCase();
    const filtered = SUPPORTED_LANGUAGES.filter(
      (lang) =>
        lang.code.toLowerCase().includes(query) ||
        lang.name.toLowerCase().includes(query)
    ).slice(0, 25);

    await interaction.respond(
      filtered.map((lang) => ({
        name: `${lang.name} (${lang.code})`,
        value: lang.code,
      }))
    );
  }
}

