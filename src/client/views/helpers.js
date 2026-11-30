'use strict';

function escHtml(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatBytes(bytes) {
  const b = Number(bytes) || 0;
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / (1024 * 1024)).toFixed(2)} MB`;
}

function playerLabel(state, pid) {
  const p = state && state.players && state.players[pid];
  if (!p) return pid === 'p1' ? '1. Oyuncu' : '2. Oyuncu';
  return `${p.avatar} ${p.name}`;
}

function playerName(state, pid) {
  const p = state && state.players && state.players[pid];
  return p ? p.name : pid === 'p1' ? '1. Oyuncu' : '2. Oyuncu';
}

function badgeLabel(type) {
  if (type === 'coop') return 'Birlikte';
  if (type === 'vs') return 'Rekabet';
  return 'Karma';
}

function formatAgo(ts) {
  if (!ts) return '';
  const sec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (sec < 20) return 'az önce';
  if (sec < 60) return `${sec} sn önce`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min} dk önce`;
  const hr = Math.floor(min / 60);
  return `${hr} sa önce`;
}

function describePresence(pp, fallbackOnline) {
  if (!pp) {
    return fallbackOnline
      ? { cls: 'viewing', text: 'Çevrimiçi' }
      : { cls: 'offline', text: 'Bağlantı bekleniyor' };
  }
  switch (pp.state) {
    case 'typing':
      return { cls: 'active', text: 'Yazıyor...' };
    case 'drawing':
      return { cls: 'active', text: 'Çiziyor...' };
    case 'active':
      return { cls: 'active', text: 'Ekranda aktif (dokunuyor)' };
    case 'viewing':
      return { cls: 'viewing', text: 'Oyunda (ekrana bakıyor)' };
    case 'away': {
      const ago = formatAgo(pp.lastInteractAt);
      return { cls: 'away', text: `Arka planda${ago ? ` • ${ago}` : ''}` };
    }
    default: {
      const ago = formatAgo(pp.lastSeen || pp.lastInteractAt);
      return { cls: 'offline', text: `Çevrimdışı${ago ? ` • ${ago}` : ''}` };
    }
  }
}

module.exports = {
  escHtml,
  formatBytes,
  playerLabel,
  playerName,
  badgeLabel,
  describePresence
};
