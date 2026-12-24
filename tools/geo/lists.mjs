const byRegion = (map) => (p) => map[p.region];
export const COUNTRIES = [
  { id: 'tr', demand: 1.01, a3: 'TUR', tol: 0.12, isle: 0.6, n: { tr: 'Türkiye', en: 'Türkiye', de: 'Türkei', fr: 'Turquie', es: 'Turquía', ar: 'تركيا' }, region: (p) => p.iso_3166_2.slice(3) },
  { id: 'de', a3: 'DEU', tol: 0.12, isle: 1.2, n: { tr: 'Almanya', en: 'Germany', de: 'Deutschland', fr: 'Allemagne', es: 'Alemania', ar: 'ألمانيا' }, region: (p) => p.iso_3166_2.slice(3).toLowerCase(), name: (p) => p.NAME_DE },
  { id: 'us', demand: 0.98, a3: 'USA', tol: 0.12, isle: 1.2, n: { tr: 'Amerika Birleşik Devletleri', en: 'United States', de: 'Vereinigte Staaten', fr: 'États-Unis', es: 'Estados Unidos', ar: 'الولايات المتحدة' }, region: (p) => p.iso_3166_2.slice(3).toLowerCase(), name: (p, w) => w.startsWith("Washington D") ? 'Washington, D.C.' : p.NAME_EN },
  { id: 'fr', a3: 'FRA', tol: 0.12, isle: 1.2, n: { tr: 'Fransa', en: 'France', de: 'Frankreich', fr: 'France', es: 'Francia', ar: 'فرنسا' }, name: (p) => p.NAME_FR,
    region: byRegion({ 'Hauts-de-France': 'hdf', 'Grand Est': 'ges', "Provence-Alpes-Côte-d'Azur": 'pac', 'Auvergne-Rhône-Alpes': 'ara', 'Nouvelle-Aquitaine': 'naq', Occitanie: 'occ', 'Bourgogne-Franche-Comté': 'bfc', 'Pays de la Loire': 'pdl', Bretagne: 'bre', Normandie: 'nor', Corse: 'cor', 'Centre-Val de Loire': 'cvl', 'Île-de-France': 'idf' }) },
  { id: 'it', a3: 'ITA', tol: 0.12, isle: 1.2, n: { tr: 'İtalya', en: 'Italy', de: 'Italien', fr: 'Italie', es: 'Italia', ar: 'إيطاليا' }, name: (p) => p.NAME_IT,
    region: byRegion({ "Valle d'Aosta": '23', Piemonte: '21', Lombardia: '25', 'Trentino-Alto Adige': '32', Liguria: '42', 'Emilia-Romagna': '45', Marche: '57', Veneto: '34', 'Friuli-Venezia Giulia': '36', Abruzzo: '65', Molise: '67', Apulia: '75', Basilicata: '77', Calabria: '78', Campania: '72', Lazio: '62', Toscana: '52', Sicily: '82', Sardegna: '88', Umbria: '55' }) },
  { id: 'gb', demand: 0.99, a3: 'GBR', tol: 0.12, isle: 1.2, n: { tr: 'Birleşik Krallık', en: 'United Kingdom', de: 'Vereinigtes Königreich', fr: 'Royaume-Uni', es: 'Reino Unido', ar: 'المملكة المتحدة' }, name: (p) => p.NAME_EN,
    region: (p) => ({ Scotland: 'sct', Wales: 'wls', 'Northern Ireland': 'nir' })[p.geonunit] ?? ({ 'North West': 'nw', 'West Midlands': 'wm', 'South West': 'sw', 'North East': 'ne', 'Yorkshire and the Humber': 'yh', 'East Midlands': 'em', East: 'ea', 'South East': 'se', 'Greater London': 'ldn' })[p.region] },
];
/* yerel ad, tr, en, de, fr, es, ar; boş = yerel ad */
const R = (s) => Object.fromEntries(s.trim().split('\n').map((l) => { const [k, ...v] = l.split(';').map((x) => x.trim()); return [k, v]; }));
export const REGIONS = {
  fr: R(`
hdf;Hauts-de-France;;;;;Alta Francia;أو دو فرانس
ges;Grand Est;;;;;Gran Este;غراند إيست
pac;Provence-Alpes-Côte d'Azur;;;;;Provenza-Alpes-Costa Azul;بروفانس ألب كوت دازور
ara;Auvergne-Rhône-Alpes;;;;;Auvernia-Ródano-Alpes;أوفيرن رون ألب
naq;Nouvelle-Aquitaine;;;;;Nueva Aquitania;نوفيل أكيتان
occ;Occitanie;Oksitanya;Occitania;Okzitanien;;Occitania;أوكسيتانيا
bfc;Bourgogne-Franche-Comté;;;;;Borgoña-Franco Condado;بورغون فرانش كونته
pdl;Pays de la Loire;;;;;Países del Loira;باي دو لا لوار
bre;Bretagne;Bretonya;Brittany;Bretagne;;Bretaña;بريتاني
nor;Normandie;Normandiya;Normandy;Normandie;;Normandía;نورماندي
cor;Corse;Korsika;Corsica;Korsika;;Córcega;كورسيكا
cvl;Centre-Val de Loire;;;;;Centro-Valle de Loira;سنتر فال دو لوار
idf;Île-de-France;;;;;Isla de Francia;إيل دو فرانس`),
  it: R(`
21;Piemonte;;Piedmont;Piemont;Piémont;Piamonte;بييمونتي
23;Valle d'Aosta;;Aosta Valley;Aostatal;Vallée d'Aoste;Valle de Aosta;وادي أوستا
25;Lombardia;Lombardiya;Lombardy;Lombardei;Lombardie;Lombardía;لومبارديا
32;Trentino-Alto Adige;;;Trentino-Südtirol;Trentin-Haut-Adige;Trentino-Alto Adigio;ترينتينو ألتو أديجي
34;Veneto;;;Venetien;Vénétie;Véneto;فينيتو
36;Friuli-Venezia Giulia;;;Friaul-Julisch Venetien;Frioul-Vénétie Julienne;Friuli-Venecia Julia;فريولي فينيتسيا جوليا
42;Liguria;Ligurya;;Ligurien;Ligurie;;ليغوريا
45;Emilia-Romagna;;;;Émilie-Romagne;Emilia-Romaña;إميليا رومانيا
52;Toscana;Toskana;Tuscany;Toskana;Toscane;;توسكانا
55;Umbria;;;Umbrien;Ombrie;Umbría;أومبريا
57;Marche;;;Marken;Marches;Marcas;ماركي
62;Lazio;;;Latium;Latium;Lacio;لاتسيو
65;Abruzzo;;;Abruzzen;Abruzzes;Abruzos;أبروتسو
67;Molise;;;;;;موليزي
72;Campania;Campania;;Kampanien;Campanie;;كامبانيا
75;Puglia;;Apulia;Apulien;Pouilles;Apulia;بوليا
77;Basilicata;;;Basilikata;Basilicate;;بازيليكاتا
78;Calabria;Calabria;;Kalabrien;Calabre;;كالابريا
82;Sicilia;Sicilya;Sicily;Sizilien;Sicile;;صقلية
88;Sardegna;Sardinya;Sardinia;Sardinien;Sardaigne;Cerdeña;سردينيا`),
  gb: R(`
nw;North West England;Kuzeybatı İngiltere;;Nordwestengland;Angleterre du Nord-Ouest;Noroeste de Inglaterra;شمال غرب إنجلترا
ne;North East England;Kuzeydoğu İngiltere;;Nordostengland;Angleterre du Nord-Est;Nordeste de Inglaterra;شمال شرق إنجلترا
yh;Yorkshire and the Humber;Yorkshire ve Humber;;Yorkshire und Humber;Yorkshire-et-Humber;Yorkshire y Humber;يوركشاير وهمبر
em;East Midlands;Doğu Midlands;;;Midlands de l'Est;Midlands Orientales;شرق ميدلاندز
wm;West Midlands;Batı Midlands;;;Midlands de l'Ouest;Midlands Occidentales;غرب ميدلاندز
ea;East of England;Doğu İngiltere;;Ostengland;Angleterre de l'Est;Este de Inglaterra;شرق إنجلترا
ldn;Greater London;Büyük Londra;;Groß-London;Grand Londres;Gran Londres;لندن الكبرى
se;South East England;Güneydoğu İngiltere;;Südostengland;Angleterre du Sud-Est;Sudeste de Inglaterra;جنوب شرق إنجلترا
sw;South West England;Güneybatı İngiltere;;Südwestengland;Angleterre du Sud-Ouest;Suroeste de Inglaterra;جنوب غرب إنجلترا
sct;Scotland;İskoçya;;Schottland;Écosse;Escocia;اسكتلندا
wls;Wales;Galler;;;Pays de Galles;Gales;ويلز
nir;Northern Ireland;Kuzey İrlanda;;Nordirland;Irlande du Nord;Irlanda del Norte;أيرلندا الشمالية`),
};
/* t ticaret, h hizmet, l liman, s sanayi, u turizm, a tarım, o lojistik */
const IL = 'Adana,Adıyaman,Afyonkarahisar,Ağrı,Amasya,Ankara,Antalya,Artvin,Aydın,Balıkesir,Bilecik,Bingöl,Bitlis,Bolu,Burdur,Bursa,Çanakkale,Çankırı,Çorum,Denizli,Diyarbakır,Edirne,Elazığ,Erzincan,Erzurum,Eskişehir,Gaziantep,Giresun,Gümüşhane,Hakkâri,Hatay,Isparta,Mersin,İstanbul,İzmir,Kars,Kastamonu,Kayseri,Kırklareli,Kırşehir,Kocaeli,Konya,Kütahya,Malatya,Manisa,Kahramanmaraş,Mardin,Muğla,Muş,Nevşehir,Niğde,Ordu,Rize,Sakarya,Samsun,Siirt,Sinop,Sivas,Tekirdağ,Tokat,Trabzon,Tunceli,Şanlıurfa,Uşak,Van,Yozgat,Zonguldak,Aksaray,Bayburt,Karaman,Kırıkkale,Batman,Şırnak,Bartın,Ardahan,Iğdır,Yalova,Karabük,Kilis,Osmaniye,Düzce'.split(',');
const IP = 'as,a,sa,a,au,h,ua,u,ua,au,s,a,a,us,a,st,ul,s,sa,su,ta,ao,sh,a,ha,hs,st,al,a,a,lt,ah,lo,th,lo,ua,au,st,sa,a,so,as,s,at,sa,st,ut,u,a,u,a,al,au,so,lt,a,ul,so,sl,a,lu,u,au,s,tu,a,sl,so,a,as,so,s,ot,ul,a,to,ul,su,ta,s,so'.split(',');
const L = (s) => s.trim().split(/\s*,\s*/).map((x) => x.split(':'));
export const CITIES = {
  tr: Object.fromEntries(IL.map((n, i) => [String(i + 1).padStart(2, '0'), [n, IP[i]]])),
  de: L(`Berlin:hu, Hamburg:lt, München:ht, Köln:th, Frankfurt:th, Stuttgart:st, Düsseldorf:th, Dortmund:so, Essen:sh, Leipzig:to, Dresden:su, Hannover:so, Nürnberg:st, Bremen:ls, Bonn:h, Mannheim:so, Karlsruhe:hs, Wiesbaden:h, Augsburg:s, Freiburg:uh, Kiel:l, Lübeck:lu, Rostock:lu, Schwerin:ua, Magdeburg:so, Erfurt:oh, Jena:sh, Mainz:hu, Koblenz:uo, Saarbrücken:ts, Potsdam:hu, Cottbus:s, Kassel:os, Würzburg:ua, Regensburg:su, Münster:ha, Bielefeld:s, Bremerhaven:l, Chemnitz:s, Ulm:s, Flensburg:l, Heidelberg:uh, Osnabrück:o`),
  us: L(`New York:th, Los Angeles:tl, Chicago:ot, Houston:sl, Phoenix:hu, Philadelphia:h, San Antonio:uh, San Diego:ul, Dallas:to, San Jose:hs, Austin:h, Jacksonville|fl:lo, San Francisco:hu, Columbus|oh:to, Indianapolis:os, Seattle:lh, Denver:ho, Washington D.C.:h, Boston:hl, Nashville:uh, Detroit:s, Oklahoma City:so, Portland|or:lt, Las Vegas:u, Memphis:o, Louisville:os, Baltimore:lh, Milwaukee:s, Albuquerque:hu, Tucson:u, Fresno:a, Sacramento:ha, Kansas City|mo:oa, Atlanta:to, Miami:ul, Tampa:ul, Orlando:u, New Orleans:lu, Minneapolis:th, Cleveland|oh:sh, Pittsburgh:hs, Cincinnati:s, St. Louis:o, Charlotte:ht, Raleigh:h, Salt Lake City:ho, Boise:ah, Billings:a, Fargo:a, Sioux Falls:ah, Omaha:oa, Des Moines:ah, Little Rock:o, Jackson|ms:a, Birmingham|al:s, Charleston|sc:lu, Virginia Beach:ul, Wilmington|de:th, Newark|nj:lo, Hartford:h, Providence:hl, Burlington|vt:ua, Manchester|nh:s, Portland|me:lu, Charleston|wv:s, Cheyenne:oa, Wichita:sa, Anchorage:lo, Honolulu:ul, Buffalo|ny:so`),
  fr: L(`Paris:hu, Marseille:lt, Lyon:ts, Toulouse:sh, Nice:u, Nantes:sh, Montpellier:hu, Strasbourg:hu, Bordeaux:ut, Lille:to, Rennes:ha, Reims:as, Le Havre:l, Saint-Étienne:s, Toulon:lu, Grenoble:hs, Dijon:ta, Angers:ah, Nîmes:u, Clermont-Ferrand:s, Le Mans:s, Brest:l, Tours:ua, Limoges:s, Amiens:ao, Metz:os, Besançon:s, Orléans:oh, Mulhouse:s, Rouen:ls, Caen:lh, Nancy:h, Perpignan:au, Ajaccio:ul, Bastia:lu, La Rochelle:ul, Poitiers:h, Versailles:u, Calais:lo`),
  it: L(`Roma:uh, Milano:th, Napoli:lu, Torino:s, Palermo:lu, Genova:ls, Bologna:os, Firenze:ut, Bari:lt, Catania:lt, Venezia:ul, Verona:ou, Messina:l, Trieste:l, Parma:as, Taranto:ls, Modena:s, Reggio di Calabria:l, Perugia:hu, Ravenna:l, Livorno:l, Cagliari:lu, Foggia:a, Salerno:lu, Ferrara:a, Sassari:au, Siracusa:ul, Pescara:tl, Bergamo:s, Trento:hu, Bolzano:ua, Ancona:l, Potenza:s, Catanzaro:h, Campobasso:a, L'Aquila:h, Aosta:u, Pisa:u, Udine:st, Olbia:lu, Lecce:u`),
  gb: L(`London:hu, Birmingham:st, Manchester:th, Leeds:hs, Glasgow:sh, Liverpool:lu, Newcastle:hl, Sheffield:s, Bristol:hl, Edinburgh:uh, Nottingham:t, Leicester:s, Cardiff:hl, Belfast:ls, Coventry:s, Stoke:s, Southampton:l, Portsmouth:l, Plymouth:l, Brighton:u, Norwich:ah, Ipswich:l, Cambridge:hu, Oxford:hu, Aberdeen:ls, Dundee:h, Inverness:u, Swansea:ls, Exeter:ua, Bournemouth:u, Sunderland:s, Middlesbrough:sl, Kingston upon Hull:l, Peterborough:oa, Luton:os, Reading:h, Blackpool:u, Londonderry:t, York:u`),
};
for (const k of ['us']) CITIES[k] = CITIES[k].map(([n, p]) => [n.trim(), p]);
/** Kaynaktaki eksik veya yaygın kullanıma uymayan adların düzeltmesi. null = yerel adı kullan. */
export const FIX = {
  'de-hb': { en: null, de: null, ar: 'بريمن' }, 'us-dc': { tr: 'Columbia Bölgesi', en: null, de: null, fr: 'District de Columbia', es: 'Distrito de Columbia', ar: 'مقاطعة كولومبيا' }, 'us-wa': { tr: null },
  27: { ar: 'غازي عنتاب' }, 23: { ar: 'إلازيغ' }, 63: { ar: 'شانلي أورفة' }, 'us-buffalo': { es: null }, 'it-reggio-calabria': { es: 'Reggio de Calabria' }, 'it-sassari': { es: null }, 'it-catanzaro': { ar: 'كاتانزارو' },
};
