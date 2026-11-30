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

module.exports = {
  escHtml,
  formatBytes,
  playerLabel,
  playerName,
  badgeLabel
};
