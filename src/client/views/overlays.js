'use strict';

const { QUICK_REACTIONS } = require('../../shared/content');
const { escHtml, formatBytes, playerLabel, playerName, describePresence } = require('./helpers');

function renderTopbar({ mode, state, net, theme, muted }) {
  const totalBytes = (net.bytesSent || 0) + (net.bytesReceived || 0);
  let dotClass = '';
  let statusText = 'Hazır';
  if (mode === 'online') {
    if (net.status === 'sse') {
      dotClass = '';
      statusText = `Canlı • ${formatBytes(totalBytes)}`;
    } else if (net.status === 'poll') {
      dotClass = 'poll';
      statusText = `Hafif Mod • ${formatBytes(totalBytes)}`;
    } else {
      dotClass = 'offline';
      statusText =
        net.queuedCount > 0 ? `Kuyrukta (${net.queuedCount})` : 'Yeniden bağlanıyor...';
    }
  } else if (mode === 'link') {
    dotClass = 'local';
    statusText = 'Sıralı Kod • 0 KB';
  } else if (mode === 'local') {
    dotClass = 'local';
    statusText = 'Aynı Cihaz';
  }

  const leftBtn = state
    ? state.game
      ? `<button type="button" class="icon-btn" data-action="back-to-lobby">← Harita / Oyunlar</button>`
      : state.journey && state.journey.inStage
      ? `<button type="button" class="icon-btn" data-action="journey-close">← Harita</button>`
      : `<button type="button" class="icon-btn" data-action="leave-room">← Çıkış</button>`
    : `<div class="brand-mark"><span class="brand-dot">♥</span><span>İkimiz</span></div>`;

  const connBtn =
    mode !== 'none'
      ? `<button type="button" class="conn-pill" data-action="open-net-modal" title="Bağlantı ve veri kullanımı">
           <span class="status-dot ${dotClass}"></span>
           <span>${escHtml(statusText)}</span>
         </button>`
      : '';

  return `
    <header class="topbar">
      <div class="topbar-left">
        ${leftBtn}
      </div>
      <div class="topbar-right">
        ${connBtn}
        <button type="button" class="icon-btn" data-action="toggle-mute" title="Sesleri aç/kapat" aria-label="Ses">
          ${muted ? '🔇' : '🔊'}
        </button>
        <button type="button" class="icon-btn" data-action="toggle-theme" title="Gündüz / Gece modu" aria-label="Tema">
          ${theme === 'dark' ? '☀️' : '🌙'}
        </button>
      </div>
    </header>
  `;
}

function renderBottomDock({ mode, state, unreadChat }) {
  if (!state) return '';

  const reactions = QUICK_REACTIONS.map(
    (emoji) =>
      `<button type="button" class="react-btn" data-action="send-react" data-emoji="${emoji}" aria-label="Tepki ${emoji}">${emoji}</button>`
  ).join('');

  const extraBtn =
    mode === 'link'
      ? `<button type="button" class="btn btn-primary btn-sm" data-action="open-share-modal">Sırayı Gönder</button>`
      : mode === 'local'
      ? `<button type="button" class="btn btn-secondary btn-sm" data-action="toggle-local-player">${escHtml(
          state.players[state.me].avatar
        )} Sıra Değiş</button>`
      : `<button type="button" class="icon-btn" data-action="open-chat">
           💬 Sohbet ${unreadChat > 0 ? `<span class="unread-dot">${unreadChat}</span>` : ''}
         </button>`;

  return `
    <div class="bottom-dock">
      <div class="dock-inner">
        <div class="react-strip">${reactions}</div>
        ${extraBtn}
      </div>
    </div>
  `;
}

function renderChatMessagesHtml(state) {
  if (!state) return '';
  const list = state.chat || [];
  if (!list.length) {
    return '<div class="muted small" style="text-align:center;padding:24px 0;">Henüz mesaj yok. Bir merhaba bırak!</div>';
  }
  return list
    .map((m) => {
      const mine = m.from === state.me;
      return `
        <div class="chat-msg ${mine ? 'mine' : ''}">
          <div class="small muted" style="font-size:0.74rem;margin-bottom:2px;">${escHtml(
            playerLabel(state, m.from)
          )}</div>
          <div>${escHtml(m.text)}</div>
        </div>
      `;
    })
    .join('');
}

function renderChatModal(state, mode, ui) {
  if (!ui.chatOpen || !state) return '';
  const otherPid = state.me === 'p1' ? 'p2' : 'p1';
  const partner = state.players[otherPid];
  let statusSub = 'Ultra hafif sohbet';
  if (mode === 'online' && partner) {
    const info = describePresence(state.partnerPresence, partner.online);
    statusSub = `<span data-presence-chat><span class="presence-dot ${info.cls}" style="display:inline-block;margin-right:5px;vertical-align:middle;"></span>${escHtml(
      playerName(state, otherPid)
    )}: <span data-presence-text>${escHtml(info.text)}</span></span>`;
  }

  return `
    <div class="modal-backdrop" data-action="close-modal-bg">
      <div class="modal-card">
        <div class="row-between">
          <div>
            <div class="h3" style="margin:0;">Mini Sohbet</div>
            <div class="small muted">${statusSub}</div>
          </div>
          <button type="button" class="icon-btn" data-action="close-chat" aria-label="Sohbeti Kapat">✕</button>
        </div>
        <div class="chat-messages" id="chat-scroll">
          ${renderChatMessagesHtml(state)}
        </div>
        <form class="row" data-form="chat-form" style="flex-wrap:nowrap;">
          <input id="chat-input" class="input" style="flex:1;" type="text" maxlength="160" autocomplete="off" placeholder="Kısa mesaj yaz..." value="${escHtml(
            ui.drafts.chatText || ''
          )}" data-draft="chatText" data-keep-focus="chatText" />
          <button type="submit" class="btn btn-primary btn-sm" data-keep-chat="1">Gönder</button>
        </form>
      </div>
    </div>
  `;
}

function renderNetModal({ mode, state, net, ui }) {
  if (!ui.netModalOpen) return '';
  const total = (net.bytesSent || 0) + (net.bytesReceived || 0);
  const lastSyncStr = net.lastSyncAt
    ? new Date(net.lastSyncAt).toLocaleTimeString('tr-TR')
    : 'Henüz yok';

  return `
    <div class="modal-backdrop" data-action="close-modal-bg">
      <div class="modal-card stack">
        <div class="row-between">
          <div class="h3">Bağlantı & Veri Kullanımı</div>
          <button type="button" class="icon-btn" data-action="close-net-modal">✕</button>
        </div>
        <div class="card" style="padding:12px;background:var(--surface-2);">
          <div class="row-between small" style="padding:4px 0;">
            <span class="muted">Bağlantı türü</span>
            <strong>${escHtml(
              mode === 'online'
                ? net.status === 'sse'
                  ? 'Canlı Akış (SSE)'
                  : net.status === 'poll'
                  ? net.storage === 'redis'
                    ? 'Bulut + Redis (0 B 304 Eşitleme)'
                    : 'Hafif 304 Eşitleme Modu'
                  : 'Çevrimdışı / Yeniden Bağlanıyor'
                : mode === 'link'
                ? 'Sıralı Kod (0 KB)'
                : 'Aynı Cihaz (Yerel)'
            )}</strong>
          </div>
          <div class="row-between small" style="padding:4px 0;">
            <span class="muted">Gönderilen veri</span>
            <strong>${formatBytes(net.bytesSent)}</strong>
          </div>
          <div class="row-between small" style="padding:4px 0;">
            <span class="muted">Alınan veri</span>
            <strong>${formatBytes(net.bytesReceived)}</strong>
          </div>
          <div class="row-between small" style="padding:4px 0;">
            <span class="muted">Toplam oturum verisi</span>
            <strong style="color:var(--ok);">${formatBytes(total)}</strong>
          </div>
          <div class="row-between small" style="padding:4px 0;">
            <span class="muted">Kuyrukta bekleyen hamle</span>
            <strong>${net.queuedCount || 0}</strong>
          </div>
          <div class="row-between small" style="padding:4px 0;">
            <span class="muted">Son eşitleme</span>
            <strong>${escHtml(lastSyncStr)}</strong>
          </div>
        </div>
        <p class="muted small" style="margin:0;">
          Karşılaştırma: Ortalama 1 WhatsApp fotoğrafı ~300 KB’dır. Bu oyunda saatlerce oynasanız bile çok daha az veri harcanır.
        </p>
        ${
          mode === 'online' && net.pollOnly && net.storage === 'memory'
            ? `<div class="low-net-banner" style="padding:10px 12px;font-size:0.82rem;">
                 <span>💡</span>
                 <span>Vercel’de iki farklı telefonun aynı odayı her zaman görebilmesi için Vercel projesindeki <strong>Storage</strong> sekmesinden ücretsiz <strong>Upstash Redis</strong> bağlamayı unutma.</span>
               </div>`
            : ''
        }
        <div class="row">
          ${
            mode === 'online'
              ? `<button type="button" class="btn btn-primary btn-sm" data-action="force-sync">Şimdi Eşitle</button>`
              : ''
          }
          ${
            state && mode === 'online'
              ? `<button type="button" class="btn btn-outline btn-sm" data-action="copy-invite">Davet Linki Kopyala</button>`
              : ''
          }
        </div>
      </div>
    </div>
  `;
}

function renderShareCodeModal(state, ui) {
  if (!ui.shareModalOpen || !state) return '';
  const nextPid = state.me === 'p1' ? 'p2' : 'p1';
  const nextName = state.players[nextPid] ? state.players[nextPid].name : 'Sevgilin';

  return `
    <div class="modal-backdrop" data-action="close-modal-bg">
      <div class="modal-card stack">
        <div class="row-between">
          <div class="h3">Sırayı ${escHtml(nextName)}’e Gönder</div>
          <button type="button" class="icon-btn" data-action="close-share-modal">✕</button>
        </div>
        <p class="muted small" style="margin:0;">
          Bu minik kodu veya linki WhatsApp / Telegram’dan gönder. O açınca senin hamleni görüp kendi sırasını oynayacak!
        </p>
        <textarea class="input" rows="4" readonly style="font-family:monospace;font-size:0.78rem;">${escHtml(
          ui.generatedShareUrl || 'Hazırlanıyor...'
        )}</textarea>
        <div class="row">
          <button type="button" class="btn btn-whatsapp" style="flex:1;" data-action="whatsapp-share-code">WhatsApp’tan Yolla</button>
          <button type="button" class="btn btn-primary" style="flex:1;" data-action="copy-share-url">Linki Kopyala</button>
          <button type="button" class="btn btn-outline btn-sm" data-action="copy-share-raw">Sadece Kod</button>
        </div>
        <div class="divider"></div>
        <div class="small muted">Sevgilinden yeni kod geldiyse buraya yapıştır:</div>
        <div class="row" style="flex-wrap:nowrap;">
          <input class="input" style="flex:1;" type="text" placeholder="Gelen link veya kod..." value="${escHtml(
            ui.drafts.importCodeModal || ''
          )}" data-draft="importCodeModal" data-keep-focus="importCodeModal" />
          <button type="button" class="btn btn-secondary btn-sm" data-action="import-link-modal">Yükle</button>
        </div>
      </div>
    </div>
  `;
}

function renderPrivacyCurtain(state, ui) {
  if (!ui.curtainForPlayer || !state) return '';
  const p = state.players[ui.curtainForPlayer];
  return `
    <div class="curtain-overlay">
      <div class="card stack" style="max-width:380px;width:100%;">
        <div style="font-size:2.4rem;">${p ? p.avatar : '💌'}</div>
        <div class="h2">Sıra şimdi: ${escHtml(p ? p.name : 'Diğer Oyuncu')}</div>
        <p class="muted small" style="margin:0;">Gizli seçimler görünmesin diye ekran kapatıldı. Hazırsan dokun!</p>
        <button type="button" class="btn btn-primary btn-block" data-action="dismiss-curtain">Hazırım, Ekranı Aç</button>
      </div>
    </div>
  `;
}

module.exports = {
  renderTopbar,
  renderBottomDock,
  renderChatModal,
  renderChatMessagesHtml,
  renderNetModal,
  renderShareCodeModal,
  renderPrivacyCurtain
};
