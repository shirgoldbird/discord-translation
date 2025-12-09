# Discord Translation Bot

A Discord bot that transcribes voice calls using DeepL's Voice API and translates them using DeepL's Translation API. The bot posts transcriptions with translations to a configured channel, using webhooks to mimic the original speaker's avatar and username.

## Features

- 🎤 Real-time voice transcription and translation using DeepL Voice API (WebSocket streaming)
- 🌍 Translation to multiple languages per user (up to 5 languages simultaneously)
- 💬 Webhook-based messages with original speaker's avatar and username
- ⚙️ Per-user language preferences
- 📝 Per-user transcription channel configuration
- ⚡ Low-latency streaming with real-time results

## Prerequisites

- Node.js 18+ (for native fetch support)
- Discord Bot Token
- DeepL API Pro subscription with Voice API access (required for v3 Voice API)
  - Note: Voice API is available on request for DeepL API Pro customers
  - See [DeepL Voice API Documentation](https://developers.deepl.com/api-reference/voice#translate-speech-in-realtime)

## Discord Bot Setup

Before you can run the bot, you need to create a Discord application and bot. Follow these steps:

### 1. Create a Discord Application

1. Go to the [Discord Developer Portal](https://discord.com/developers/applications)
2. Click **"New Application"** in the top right
3. Give your application a name (e.g., "Translation Bot")
4. Click **"Create"**

### 2. Create a Bot User

1. In your application, go to the **"Bot"** section in the left sidebar
2. Click **"Add Bot"** and confirm
3. Under **"Privileged Gateway Intents"**, enable:
   - ✅ **Message Content Intent** (if you plan to use message-based commands)
4. Click **"Save Changes"**

### 3. Get Your Bot Token

1. Still in the **"Bot"** section, find the **"Token"** section
2. Click **"Reset Token"** or **"Copy"** to get your bot token
3. **⚠️ Important:** Keep this token secret! Never share it publicly or commit it to version control
4. You'll add this to your `.env` file as `DISCORD_TOKEN`

### 4. Set Up Bot Permissions

1. Go to the **"OAuth2"** → **"URL Generator"** section in the left sidebar
2. Under **"Scopes"**, select:
   - ✅ **bot**
   - ✅ **applications.commands**
3. Under **"Bot Permissions"**, select:
   
   **General Permissions:**
   - ✅ **Manage Webhooks**
   - ✅ **View Channels**
   
   **Text Permissions:**
   - ✅ **Send Messages**
   - ✅ **Use Slash Commands**
   
   **Voice Permissions:**
   - ✅ **Connect**
   - ✅ **Use Voice Activity**
4. Copy the generated URL at the bottom of the page

### 5. Invite Bot to Your Server

1. Open the generated URL in your browser
2. Select the Discord server where you want to add the bot
3. Click **"Authorize"** and complete any CAPTCHA if prompted
4. Make sure you have **"Manage Server"** permissions on the server

### 6. Verify Bot Permissions

1. Go to your Discord server
2. Right-click on your server name → **"Server Settings"** → **"Roles"**
3. Find your bot's role (should be named after your bot)
4. Verify all the required permissions are enabled:
   
   **General Permissions:**
   - Manage Webhooks
   - View Channels
   
   **Text Permissions:**
   - Send Messages
   - Use Slash Commands
   
   **Voice Permissions:**
   - Connect
   - Use Voice Activity

Your bot is now set up! Add the bot token to your `.env` file and you're ready to run it.

## Setup

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Set up environment variables:**
   Create a `.env` file in the root directory (or copy from the example):
   ```env
   DISCORD_TOKEN=your_discord_bot_token_here
   DEEPL_API_KEY=your_deepl_api_key_here
   # DeepL API Endpoint (defaults to pro)
   # Pro endpoint: https://api.deepl.com
   # Free endpoint: https://api-free.deepl.com
   DEEPL_API_ENDPOINT=https://api.deepl.com
   # Command Registration Type: 'guild' for testing (appears immediately), 'global' for production
   # Use 'guild' during development, switch to 'global' when ready for production
   COMMAND_REGISTRATION_TYPE=guild
   ```
   
   Replace `your_discord_bot_token_here` with the bot token you copied from the Discord Developer Portal (see [Discord Bot Setup](#discord-bot-setup) above).
   
   **Command Registration:**
   - `guild` (default): Commands are registered per-server and appear immediately. Recommended for testing.
   - `global`: Commands are registered globally and can take up to 1 hour to appear. Recommended for production.

3. **Build the bot:**
   ```bash
   npm run build
   ```

4. **Run the bot:**
   ```bash
   npm start
   ```

   Or for development with auto-reload:
   ```bash
   npm run dev
   ```

## Bot Permissions

Your Discord bot needs the following permissions:

**Scopes:**
- **Bot** (scope)
- **Application Commands** (scope)

**General Permissions:**
- **Manage Webhooks**
- **View Channels**

**Text Permissions:**
- **Send Messages**
- **Use Slash Commands**

**Voice Permissions:**
- **Connect** (to voice channels)
- **Use Voice Activity**

## Commands

### `/set-channel <channel>`
Set the text channel where transcriptions will be posted. Each user configures their own channel.

### `/add-language <language>`
Add a target language for translations. You can add multiple languages, and all will be included in each transcription.

**Supported languages:** English (en), Spanish (es), French (fr), German (de), Italian (it), Portuguese (pt), Russian (ru), Japanese (ja), Chinese (zh), Korean (ko), and many more. Use autocomplete to see all options.

### `/remove-language <language>`
Remove a target language from your preferences.

### `/list-languages`
Show all your configured translation languages.

### `/join`
Join your current voice channel and start listening for speech. The bot will only transcribe users who have configured their preferences.

### `/leave`
Leave the voice channel and stop transcribing.

## Usage Flow

1. Each user sets their transcription channel using `/set-channel`
2. Each user adds their preferred translation languages using `/add-language` (up to 5 languages)
3. A user joins a voice channel and runs `/join` to start the bot
4. When users speak, the bot:
   - Captures audio in real-time (OPUS format in OGG container)
   - Streams audio to DeepL Voice API via WebSocket
   - Receives transcriptions and translations in real-time
   - After 2 seconds of inactivity, posts the complete transcription + translations to their configured channel
   - Uses webhooks to mimic their avatar and username

## Technical Details

The bot uses DeepL's Voice API v3 which provides:
- **Real-time streaming**: Audio is streamed via WebSocket for low latency
- **Combined transcription + translation**: Both happen in a single API call
- **Multiple target languages**: Up to 5 languages can be translated simultaneously
- **Auto language detection**: Source language is automatically detected
- **OPUS audio format**: Optimized for low bandwidth (32 kbps recommended)

## Configuration Storage

User preferences are stored in `user-preferences.json` in the project root. This file is automatically created and managed by the bot.

## API Limitations

Based on DeepL Voice API constraints:
- Maximum 5 target languages per stream
- Maximum streaming connection duration: 3 hours
- Audio chunk size: should not exceed 100 kilobyte or 1 second duration
- Recommended chunk duration: 50-250 milliseconds for low latency
- Audio stream speed: maximum 2x real-time
- Timeout: If no data is received for 30 seconds, the session will be terminated

## License

MIT