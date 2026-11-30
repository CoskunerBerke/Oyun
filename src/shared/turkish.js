'use strict';

// Sistem dilinden bağımsız deterministik Türkçe büyük/küçük harf dönüşümü
const LOWER_TO_UPPER = {
  i: 'İ',
  ı: 'I',
  ğ: 'Ğ',
  ü: 'Ü',
  ş: 'Ş',
  ö: 'Ö',
  ç: 'Ç'
};

const UPPER_TO_LOWER = {
  İ: 'i',
  I: 'ı',
  Ğ: 'ğ',
  Ü: 'ü',
  Ş: 'ş',
  Ö: 'ö',
  Ç: 'ç'
};

const TR_ALPHABET_UPPER = 'ABCÇDEFGĞHIİJKLMNOÖPRSŞTUÜVYZ';
const TR_LETTER_SET = new Set(TR_ALPHABET_UPPER.split(''));

function trUpper(str) {
  return String(str || '')
    .split('')
    .map((ch) => LOWER_TO_UPPER[ch] || ch.toUpperCase())
    .join('');
}

function trLower(str) {
  return String(str || '')
    .split('')
    .map((ch) => UPPER_TO_LOWER[ch] || ch.toLowerCase())
    .join('');
}

function trNormalizeForCompare(str) {
  return trLower(String(str || '').trim())
    .replace(/[.,!?;:'"()\-_]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// ASCII toleranslı eşleştirme (zayıf/yabancı klavyede "cicek" yazınca "çiçek" ile eşleşebilsin)
function trFoldAscii(str) {
  return trNormalizeForCompare(str)
    .replace(/ç/g, 'c')
    .replace(/ğ/g, 'g')
    .replace(/ı/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ş/g, 's')
    .replace(/ü/g, 'u');
}

function trFuzzyMatch(guess, target) {
  const a = trNormalizeForCompare(guess);
  const b = trNormalizeForCompare(target);
  if (!a || !b) return false;
  if (a === b) return true;
  return trFoldAscii(a) === trFoldAscii(b);
}

function isValidTurkishLetters(str) {
  const up = trUpper(str);
  if (!up.length) return false;
  for (const ch of up) {
    if (!TR_LETTER_SET.has(ch)) return false;
  }
  return true;
}

function shuffleArray(arr, seedFn = Math.random) {
  const copy = arr.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(seedFn() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

module.exports = {
  TR_ALPHABET_UPPER,
  trUpper,
  trLower,
  trNormalizeForCompare,
  trFoldAscii,
  trFuzzyMatch,
  isValidTurkishLetters,
  shuffleArray
};
