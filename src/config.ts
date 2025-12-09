import dotenv from 'dotenv';

dotenv.config();

export const config = {
  discordToken: process.env.DISCORD_TOKEN || '',
  deeplApiKey: process.env.DEEPL_API_KEY || '',
  deeplApiEndpoint: process.env.DEEPL_API_ENDPOINT || 'https://api.deepl.com',
  // Command registration type: 'guild' for testing (appears immediately), 'global' for production
  // Set to 'global' when ready for public use
  commandRegistrationType: (process.env.COMMAND_REGISTRATION_TYPE || 'guild').toLowerCase() as 'guild' | 'global',
};

if (!config.discordToken) {
  throw new Error('DISCORD_TOKEN environment variable is required');
}

if (!config.deeplApiKey) {
  throw new Error('DEEPL_API_KEY environment variable is required');
}

