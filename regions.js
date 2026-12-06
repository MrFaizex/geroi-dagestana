/* Справочник 89 субъектов РФ (состав по российскому законодательству на 2026 год).
   Формат строки: Полное название | русские ключи через / | английские ключи через /
   Используется, чтобы сопоставить контуры из любого набора геоданных (русские или английские названия). */
(() => {
  'use strict';
  const RAW = `
Республика Адыгея|адыгея|adygea/adygey
Республика Алтай|алтай|altai republic/gorno-altay
Алтайский край|алтайский|altai krai/altay krai
Амурская область|амурская|amur
Архангельская область|архангельская|arkhangelsk
Астраханская область|астраханская|astrakhan
Республика Башкортостан|башкортостан/башкирия|bashkortostan
Белгородская область|белгородская|belgorod
Брянская область|брянская|bryansk
Республика Бурятия|бурятия|buryat
Владимирская область|владимирская|vladimir
Волгоградская область|волгоградская|volgograd
Вологодская область|вологодская|vologda
Воронежская область|воронежская|voronezh
Республика Дагестан|дагестан|dagestan
Донецкая Народная Республика|донецкая/днр/донецк|donetsk
Еврейская автономная область|еврейская|jewish/yevrey
Забайкальский край|забайкальский|zabaykal/transbaikal
Запорожская область|запорожская|zaporizhzhia/zaporozhye/zaporizhia
Ивановская область|ивановская|ivanovo
Республика Ингушетия|ингушетия|ingush
Иркутская область|иркутская|irkutsk
Кабардино-Балкарская Республика|кабардино-балкарская/кабардино-балкария|kabardino
Калининградская область|калининградская|kaliningrad
Республика Калмыкия|калмыкия|kalmyk
Калужская область|калужская|kaluga
Камчатский край|камчатский|kamchat
Карачаево-Черкесская Республика|карачаево-черкесская/карачаево-черкесия|karachay
Республика Карелия|карелия|karelia
Кемеровская область — Кузбасс|кемеровская/кузбасс|kemerovo/kuzbass
Кировская область|кировская|kirov
Республика Коми|коми|komi
Костромская область|костромская|kostroma
Краснодарский край|краснодарский|krasnodar
Красноярский край|красноярский|krasnoyarsk
Республика Крым|крым|crimea/krym
Курганская область|курганская|kurgan
Курская область|курская|kursk
Ленинградская область|ленинградская|leningrad
Липецкая область|липецкая|lipetsk
Луганская Народная Республика|луганская/лнр|luhansk/lugansk
Магаданская область|магаданская|magadan
Республика Марий Эл|марий эл|mari el/mariy el
Республика Мордовия|мордовия|mordov
Москва|москва|moscow/moscow city
Московская область|московская|moscow oblast/moscow region
Мурманская область|мурманская|murmansk
Ненецкий автономный округ|ненецкий|nenets
Нижегородская область|нижегородская|nizhny novgorod/nizhniy novgorod/nizhegorod
Новгородская область|новгородская|novgorod
Новосибирская область|новосибирская|novosibirsk
Омская область|омская|omsk
Оренбургская область|оренбургская|orenburg
Орловская область|орловская|oryol/orel
Пензенская область|пензенская|penza
Пермский край|пермский|perm
Приморский край|приморский|primorsk/primorye
Псковская область|псковская|pskov
Ростовская область|ростовская|rostov
Рязанская область|рязанская|ryazan
Самарская область|самарская|samara
Санкт-Петербург|санкт-петербург|saint petersburg/st petersburg
Саратовская область|саратовская|saratov
Республика Саха (Якутия)|саха якутия/якутия|sakha/yakut
Сахалинская область|сахалинская|sakhalin
Свердловская область|свердловская|sverdlovsk
Севастополь|севастополь|sevastopol
Республика Северная Осетия — Алания|северная осетия/алания|north ossetia/alania
Смоленская область|смоленская|smolensk
Ставропольский край|ставропольский|stavropol
Тамбовская область|тамбовская|tambov
Республика Татарстан|татарстан|tatarstan
Тверская область|тверская|tver
Томская область|томская|tomsk
Тульская область|тульская|tula
Республика Тыва|тыва/тува|tuva/tyva
Тюменская область|тюменская|tyumen
Удмуртская Республика|удмуртская/удмуртия|udmurt
Ульяновская область|ульяновская|ulyanovsk
Хабаровский край|хабаровский|khabarovsk
Республика Хакасия|хакасия|khakas
Херсонская область|херсонская|kherson
Ханты-Мансийский автономный округ — Югра|ханты-мансийский/хмао/югра|khanty
Челябинская область|челябинская|chelyabinsk
Чеченская Республика|чеченская/чечня|chechen/chechnya
Чувашская Республика|чувашская/чувашия|chuvash
Чукотский автономный округ|чукотский|chukot
Ямало-Ненецкий автономный округ|ямало-ненецкий|yamal
Ярославская область|ярославская|yaroslavl
`;

  const STOP = /(^|\s)(республика|респ|область|обл|край|автономный|автономная|округ|ао|город|г|федерального|значения|oblast|republic|krai|kray|region|autonomous|okrug|province|city|of|the)(?=\s|$)/g;
  const norm = s => String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/[().,—–"«»'’`]/g, ' ').replace(/\s+/g, ' ').trim();
  const strip = s => norm(s).replace(STOP, ' ').replace(/\s+/g, ' ').trim();

  const list = RAW.trim().split('\n').map((line, i) => {
    const [name, ru, en] = line.split('|');
    const aliases = [...(ru || '').split('/'), ...(en || '').split('/')].map(strip).filter(Boolean);
    const raw = [name, ...(ru || '').split('/'), ...(en || '').split('/')].map(norm).filter(Boolean);
    return { id: 'r' + String(i + 1).padStart(2, '0'), name, aliases, raw, full: strip(name) };
  });

  const cache = new Map();
  /** Находит субъект по названию (любая строка из свойств контура). */
  function byName(text) {
    const rawKey = norm(text), key = strip(text);
    if (!key) return null;
    const ck = rawKey + '|' + key;
    if (cache.has(ck)) return cache.get(ck);
    let hit = list.find(r => r.raw.includes(rawKey)) || list.find(r => r.full === key || r.aliases.includes(key));
    if (!hit) {                                   // мягкое совпадение: самый длинный подходящий ключ
      let best = 0;
      for (const r of list) for (const a of r.aliases) {
        if (a.length >= 6 && key.includes(a) && a.length > best) { best = a.length; hit = r; }
      }
    }
    cache.set(ck, hit || null);
    return hit || null;
  }

  /** Находит субъект по свойствам GeoJSON-объекта. */
  function match(props) {
    const vals = Object.values(props || {}).filter(v => typeof v === 'string' && v.length < 90 && /[A-Za-zА-Яа-яЁё]/.test(v));
    // сначала точные совпадения по любому значению, затем мягкие
    for (const v of vals) { const k = norm(v); const r = list.find(x => x.raw.includes(k)); if (r) return r; }
    for (const v of vals) { const k = strip(v); const r = list.find(x => x.full === k || x.aliases.includes(k)); if (r) return r; }
    for (const v of vals) { const r = byName(v); if (r) return r; }
    return null;
  }

  window.DAG_REGIONS = { list, byName, match, norm, count: list.length };
})();
