import { test } from 'node:test';
import assert from 'node:assert/strict';
import { semaTemizle, soruTemizle, gorunumIstemi, gorunumCevabi } from '../api/_lib/gorunum.ts';

const sema = { boyutlar: [{ id: 'parite', ad: 'Currency pair' }, { id: 'karsiTaraf', ad: 'Counterparty' }], olculer: [{ id: 'toplam', ad: 'Total P&L (USD)', tur: 'para' }, { id: 'adet', ad: 'Legs', tur: 'sayi' }] };

test('schema from the browser: bad ids and long names dropped, empty lists rejected', () => {
  const t = semaTemizle({ boyutlar: [{ id: 'parite', ad: ' Currency "pair" \u0001' }, { id: 'drop table', ad: 'x' }, { id: 'ok', ad: 'y'.repeat(200) }], olculer: [{ id: 'toplam', ad: 'Total', tur: 'para' }, { id: 'adet', ad: 'Legs', tur: 'weird' }] });
  assert.deepEqual(t.boyutlar.map(b => b.id), ['parite', 'ok']);
  assert.equal(t.boyutlar[0].ad, 'Currency  pair');
  assert.equal(t.boyutlar[1].ad.length, 60);
  assert.deepEqual(t.olculer, [{ id: 'toplam', ad: 'Total', tur: 'para' }, { id: 'adet', ad: 'Legs' }]);
  assert.equal(semaTemizle({ boyutlar: [], olculer: [{ id: 'a', ad: 'b' }] }), null);
  assert.equal(semaTemizle('x'), null);
  assert.equal(soruTemizle('  top\u0000 5\n\n pairs ' + 'x'.repeat(300)).length, 200);
});

test('prompt carries names and ids only, asks for JSON only', () => {
  const { system, user } = gorunumIstemi(sema, 'top 5 counterparties');
  assert.ok(system.includes('karsiTaraf = "Counterparty"'));
  assert.ok(system.includes('toplam = "Total P&L (USD)" (para)'));
  assert.ok(system.includes('ONLY a JSON object'));
  assert.equal(user, 'top 5 counterparties');
});

test('model answer: fenced JSON with prose is read; unknown ids rejected; limits applied', () => {
  assert.deepEqual(gorunumCevabi('Sure:\n```json\n{"boyut":"karsiTaraf","olcu":"toplam","tur":"bar","ilkN":5}\n```', sema), { tarif: { boyut: 'karsiTaraf', olcu: 'toplam', tur: 'cubuk', sirala: 'azalan', ilkN: 5 } });
  assert.deepEqual(gorunumCevabi('{"boyut":"trader","olcu":"toplam"}', sema), { hata: 'boyut' });
  assert.deepEqual(gorunumCevabi('{"boyut":"parite","olcu":"net"}', sema), { hata: 'olcu' });
  assert.deepEqual(gorunumCevabi('no json here', sema), { hata: 'json' });
  assert.deepEqual(gorunumCevabi('[1,2]', sema), { hata: 'json' });
  const r = gorunumCevabi('{"boyut":"parite","olcu":"adet","tur":"tablo","ilkN":999,"filtre":" EUR/USD  "}', sema);
  assert.deepEqual(r, { tarif: { boyut: 'parite', olcu: 'adet', tur: 'tablo', sirala: 'azalan', ilkN: 50, filtre: 'EUR/USD' } });
});

test('model answer: a display name or another case is mapped back to the id', () => {
  // Seen live (10.12): Turkish UI sends parite = "Parite"; Gemini answered "Parite" and the view failed with 422.
  const tr = { boyutlar: [{ id: 'parite', ad: 'Parite' }, { id: 'trader', ad: 'Trader' }, { id: 'ilce', ad: 'İlçe' }], olculer: [{ id: 'toplam', ad: 'Toplam K/Z (USD)', tur: 'para' }, { id: 'mtm', ad: 'MTM (USD)', tur: 'para' }] };
  assert.deepEqual(gorunumCevabi('{"boyut":"Parite","olcu":"toplam"}', tr), { tarif: { boyut: 'parite', olcu: 'toplam', tur: 'cubuk' } });
  assert.deepEqual(gorunumCevabi('{"boyut":"TRADER","olcu":"MTM"}', tr), { tarif: { boyut: 'trader', olcu: 'mtm', tur: 'cubuk' } });
  assert.deepEqual(gorunumCevabi('{"boyut":"İlçe","olcu":"Toplam K/Z"}', tr), { tarif: { boyut: 'ilce', olcu: 'toplam', tur: 'cubuk' } });
  assert.deepEqual(gorunumCevabi('{"boyut":"Currency pair","olcu":"Legs"}', sema), { tarif: { boyut: 'parite', olcu: 'adet', tur: 'cubuk' } });
  // Still rejected: no entry matches, or more than one does.
  assert.deepEqual(gorunumCevabi('{"boyut":"Pair","olcu":"toplam"}', tr), { hata: 'boyut' });
  const ikili = { boyutlar: [{ id: 'a', ad: 'B' }, { id: 'b', ad: 'A' }], olculer: [{ id: 'x', ad: 'X' }] };
  assert.deepEqual(gorunumCevabi('{"boyut":"A","olcu":"x"}', ikili), { hata: 'boyut' });
  assert.deepEqual(gorunumCevabi('{"boyut":5,"olcu":"x"}', ikili), { hata: 'boyut' });
});

test('prompt asks for ids copied exactly and filters only for real labels', () => {
  const { system } = gorunumIstemi(sema, 'where do we lose the most money');
  assert.ok(system.includes('copy it exactly, never the quoted name'));
  assert.ok(system.includes('Never put other words of the question in it'));
});
