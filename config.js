module.exports = {
  // Bot settings
  prefix: '!',
  
  // Command names
  commands: {
    giveaway: 'çekiliş',
    end: 'bitir',
    reroll: 'tekrarla'
  },
  
  // Embed colors
  colors: {
    giveaway: '#FF0000',
    ended: '#00FF00',
    noParticipants: '#808080'
  },
  
  // Emoji used for giveaways
  emoji: '🎉',
  
  // Messages
  messages: {
    noPermission: 'Bu komutu kullanmak için yönetici izinlerine sahip olmalısınız!',
    invalidTimeFormat: 'Geçersiz zaman formatı! d (dakika), s (saat), g (gün) kullanın.',
    giveawayStarted: 'Çekiliş başlatıldı!',
    giveawayEnded: 'Çekiliş sona erdi!',
    notEnoughParticipants: 'Yeterli katılımcı yok.',
    alreadyEntered: 'Bu çekilişe zaten katıldınız!',
    enteredSuccessfully: 'Çekilişe başarıyla katıldınız!',
    invalidCommand: 'Geçersiz komut kullanımı. Yardım için README dosyasına bakın.'
  }
};