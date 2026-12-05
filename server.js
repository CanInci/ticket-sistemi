// Load .env file in local development (optional on Render)
try {
  require('dotenv').config();
} catch (err) {
  // dotenv not available, using system environment variables
}

const { createPool } = require('./lib/db');
const { bootstrap } = require('./lib/bootstrap');
const slaMonitor = require('./lib/sla-monitor');
const { createApp } = require('./app');

(async () => {
  if (!process.env.SESSION_SECRET) {
    console.warn('⚠️  UYARI: SESSION_SECRET tanımlı değil; yeniden başlatmada oturumlar kapanır.');
  }

  console.log('🚀 Ticket Sistemi başlatılıyor...\n');

  const pool = createPool();

  // Tüm şema (temel + genişletilmiş), geçişler ve örnek veriler her açılışta otomatik hazırlanır.
  // Ayrıca "npm run init-extended" çalıştırmaya gerek yoktur.
  console.log('📊 Veritabanı hazırlanıyor...');
  await bootstrap(pool, { samples: process.env.LOAD_SAMPLE_DATA !== 'false' });
  console.log('✓ Veritabanı hazır');

  // SLA ihlal kontrolü: dakikada bir
  slaMonitor.start(pool);

  const port = process.env.PORT || 3000;
  const app = createApp(pool);

  app.listen(port, () => {
    console.log('\n✅ Ticket Sistemi hazır!');
    console.log(`\n🌐 Uygulama çalışıyor: http://localhost:${port}\n`);
  });
})().catch(err => {
  console.error('❌ Başlatma hatası:', err);
  process.exit(1);
});
