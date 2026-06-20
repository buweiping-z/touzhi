import { fetchHttpKLine, toHttpSymbol } from './src/providers/http-kline.js';
const result = await fetchHttpKLine('1.512480', 5);
console.log('secid=1.512480 -> symbol=' + toHttpSymbol('1.512480'));
console.log('bars:', result.length);
if (result.length > 0) {
  const k = result[0];
  console.log('first:', k.date, 'O:', k.open, 'C:', k.close, 'V:', k.volume, 'chgPct:', k.changePct);
  console.log('OK: data looks valid');
} else {
  console.log('WARN: no data (network issue?)');
}
