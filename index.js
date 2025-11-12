const { Client, GatewayIntentBits, Partials, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const dotenv = require('dotenv');
const config = require('./config');
const fs = require('fs').promises;
dotenv.config();

// Create a new client instance
const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildMembers
  ],
  partials: [Partials.Channel]
});

// Load giveaways from file on startup
let giveaways = new Map();

async function loadGiveaways() {
  try {
    const data = await fs.readFile('./giveaways.json', 'utf8');
    const giveawaysArray = JSON.parse(data);
    giveawaysArray.forEach(giveaway => {
      // Convert participants array back to Set
      giveaway.participants = new Set(giveaway.participants);
      giveaways.set(giveaway.messageId, giveaway);
      
      // Schedule remaining time for active giveaways
      const timeLeft = giveaway.endTime - Date.now();
      if (timeLeft > 0) {
        setTimeout(() => endGiveaway(giveaway.messageId), timeLeft);
      } else {
        // If giveaway should have ended already, end it now
        endGiveaway(giveaway.messageId);
      }
    });
    console.log(`Loaded ${giveawaysArray.length} giveaways from storage`);
  } catch (error) {
    console.log('No giveaways file found or error loading giveaways, starting fresh');
  }
}

// Save giveaways to file
async function saveGiveaways() {
  try {
    // Convert Map to array and Sets to arrays for JSON serialization
    const giveawaysArray = Array.from(giveaways.values()).map(giveaway => ({
      ...giveaway,
      participants: Array.from(giveaway.participants)
    }));
    await fs.writeFile('./giveaways.json', JSON.stringify(giveawaysArray, null, 2));
  } catch (error) {
    console.error('Error saving giveaways:', error);
  }
}

client.once('ready', () => {
  console.log('Giveaway bot is ready!');
  loadGiveaways();
});

// Command handler
client.on('messageCreate', async message => {
  if (message.author.bot) return;
  
  const args = message.content.slice(1).trim().split(/ +/);
  const command = args.shift().toLowerCase();
  
  // Start a giveaway
  if (command === config.commands.giveaway) {
    if (!message.member.permissions.has('Administrator')) {
      return message.reply(config.messages.noPermission);
    }
    
    const time = args[0];
    const winnerCount = parseInt(args[1]);
    const prize = args.slice(2).join(' ');
    
    if (!time || isNaN(winnerCount) || !prize) {
      return message.reply('Usage: !giveaway <time> <winner count> <prize>\nExample: !giveaway 10m 1 Discord Nitro');
    }
    
    const timeMs = parseTime(time);
    if (!timeMs) {
      return message.reply(config.messages.invalidTimeFormat);
    }
    
    // Create embed
    const embed = new EmbedBuilder()
      .setTitle(`${config.emoji} GIVEAWAY ${config.emoji}`)
      .setDescription(`**Prize:** ${prize}\n**Winners:** ${winnerCount}\n**Ends:** <t:${Math.floor((Date.now() + timeMs) / 1000)}:R>`)
      .setColor(config.colors.giveaway)
      .setFooter({ text: `React with ${config.emoji} to participate!` });
    
    // Create button
    const row = new ActionRowBuilder()
      .addComponents(
        new ButtonBuilder()
          .setCustomId('enter_giveaway')
          .setLabel('Enter Giveaway')
          .setStyle(ButtonStyle.Primary)
          .setEmoji(`${config.emoji}`)
      );
    
    const giveawayMessage = await message.channel.send({ embeds: [embed], components: [row] });
    
    // Store giveaway data
    const giveawayData = {
      messageId: giveawayMessage.id,
      channelId: message.channel.id,
      guildId: message.guild.id,
      prize,
      winnerCount,
      endTime,
      participants: new Set(),
      host: message.author.id
    };

    giveaways.set(giveawayMessage.id, giveawayData);
    await saveGiveaways();

    // Schedule giveaway end
    setTimeout(() => endGiveaway(giveawayMessage.id), timeMs);
    
    message.delete().catch(console.error);
  }
  
  // End a giveaway early
  if (command === config.commands.end) {
    if (!message.member.permissions.has('Administrator')) {
      return message.reply('You need administrator permissions to end a giveaway!');
    }
    
    const messageId = args[0];
    if (!messageId) {
      return message.reply('Please provide the message ID of the giveaway to end!');
    }
    
    if (!giveaways.has(messageId)) {
      return message.reply('That giveaway does not exist or has already ended!');
    }
    
    endGiveaway(messageId);
  }
  
  // Reroll a giveaway
  if (command === config.commands.reroll) {
    if (!message.member.permissions.has('Administrator')) {
      return message.reply('You need administrator permissions to reroll a giveaway!');
    }
    
    const messageId = args[0];
    if (!messageId) {
      return message.reply('Please provide the message ID of the giveaway to reroll!');
    }
    
    rerollGiveaway(messageId);
  }
});

// Handle button interactions
client.on('interactionCreate', async interaction => {
  if (!interaction.isButton()) return;
  
  if (interaction.customId === 'enter_giveaway') {
    const giveaway = giveaways.get(interaction.message.id);
    
    if (!giveaway) {
      return interaction.reply({ content: 'This giveaway has ended!', ephemeral: true });
    }
    
    if (giveaway.participants.has(interaction.user.id)) {
      return interaction.reply({ content: config.messages.alreadyEntered, ephemeral: true });
    }
    
    giveaway.participants.add(interaction.user.id);
    await saveGiveaways();

    await interaction.reply({ content: config.messages.enteredSuccessfully, ephemeral: true });
    
    // Update participant count
    const embed = EmbedBuilder.from(interaction.message.embeds[0]);
    const updatedEmbed = EmbedBuilder.from(embed)
      .setDescription(`${embed.data.description}\n**Participants:** ${giveaway.participants.size}`);
    
    await interaction.message.edit({ embeds: [updatedEmbed] });
  }
});

// Function to end a giveaway
async function endGiveaway(messageId) {
  const giveaway = giveaways.get(messageId);
  if (!giveaway) return;
  
  const guild = await client.guilds.fetch(giveaway.guildId);
  const channel = await guild.channels.fetch(giveaway.channelId);
  const message = await channel.messages.fetch(messageId);
  
  // Get winners
  const participants = Array.from(giveaway.participants);
  let winners = [];
  
  if (participants.length > 0) {
    // Shuffle participants and select winners
    for (let i = participants.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [participants[i], participants[j]] = [participants[j], participants[i]];
    }
    
    winners = participants.slice(0, Math.min(giveaway.winnerCount, participants.length));
  }
  
  // Create result embed
  const embed = EmbedBuilder.from(message.embeds[0]);
  
  if (winners.length > 0) {
    const winnerMentions = winners.map(id => `<@${id}>`).join(', ');
    const updatedEmbed = EmbedBuilder.from(embed)
      .setTitle(`${config.emoji} GIVEAWAY ENDED ${config.emoji}`)
      .setDescription(`${embed.data.description}\n**Participants:** ${participants.length}`)
      .addFields(
        { name: 'Winner(s)', value: winnerMentions }
      )
      .setColor(config.colors.ended);
    
    await message.edit({ embeds: [updatedEmbed], components: [] });
    
    // Announce winners
    await channel.send(`Congratulations ${winnerMentions}! You won **${giveaway.prize}**!`);
  } else {
    const updatedEmbed = EmbedBuilder.from(embed)
      .setTitle(`${config.emoji} GIVEAWAY ENDED ${config.emoji}`)
      .setDescription(`${embed.data.description}\n**Participants:** 0`)
      .addFields(
        { name: 'Status', value: config.messages.notEnoughParticipants }
      )
      .setColor(config.colors.noParticipants);
    
    await message.edit({ embeds: [updatedEmbed], components: [] });
    
    await channel.send('The giveaway has ended with not enough participants.');
  }
  
  // Remove giveaway from active giveaways
  giveaways.delete(messageId);
  await saveGiveaways();
}

// Function to reroll a giveaway
async function rerollGiveaway(messageId) {
  const giveaway = giveaways.get(messageId);
  if (giveaway) {
    return; // Giveaway is still active
  }
  
  // Fetch the message
  try {
    const channel = await client.channels.fetch(giveaway.channelId);
    const message = await channel.messages.fetch(messageId);
    
    const embed = message.embeds[0];
    const participantsField = embed.fields.find(field => field.name === 'Participants');
    const participantsCount = participantsField ? parseInt(participantsField.value) : 0;
    
    if (participantsCount <= 0) {
      return channel.send('Cannot reroll - no participants!');
    }
    
    // For simplicity, we'll need to store participants somewhere for rerolling
    // In a production bot, you'd want to store this in a database
    channel.send('Reroll feature requires database storage for full functionality.');
  } catch (error) {
    console.error('Error rerolling giveaway:', error);
  }
}

// Parse time string (e.g., 10d, 2s, 1g)
function parseTime(timeString) {
  const unit = timeString.slice(-1);
  const amount = parseInt(timeString.slice(0, -1));
  
  if (isNaN(amount)) return null;
  
  switch (unit) {
    case 'd': return amount * 60 * 1000; // dakika
    case 's': return amount * 60 * 60 * 1000; // saat
    case 'g': return amount * 24 * 60 * 60 * 1000; // gün
    default: return null;
  }
}

// Login to Discord
client.login(process.env.TOKEN);