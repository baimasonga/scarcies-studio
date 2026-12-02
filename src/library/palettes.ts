// Colour palettes. Colours are chosen to evoke each textile tradition; they are
// not taken from any manufacturer's colour card. The first colour is the
// ground (background) of a print.

import { Palette } from './types';

export const PALETTES: Palette[] = [
  // West Africa
  { id: 'kente-gold', name: 'Kente gold', colors: ['#f2b705', '#0b6e4f', '#c1121f', '#111111', '#f6ead2'], region: 'West Africa', tradition: 'Asante and Ewe strip weaving (Ghana, Togo)', tags: ['kente', 'gold', 'royal', 'ghana', 'bright'], note: 'Gold ground with green, red and black, the best-known strip-weave combination.' },
  { id: 'kente-ewe', name: 'Ewe cloth', colors: ['#2f5d8c', '#e8c547', '#b23a2e', '#1c1c1c', '#e9e2cf', '#4f8a3c'], region: 'West Africa', tradition: 'Ewe strip weaving (Ghana, Togo)', tags: ['kente', 'ewe', 'blue', 'ghana', 'togo'], note: 'Cooler blues with gold and red, typical of Ewe cloth.' },
  { id: 'adire-indigo', name: 'Adire indigo', colors: ['#1c2f5e', '#dfe6f2', '#3f5f9e', '#0f1a36', '#8fa7d1'], region: 'West Africa', tradition: 'Yoruba adire resist dyeing (Nigeria)', tags: ['adire', 'indigo', 'blue', 'nigeria', 'yoruba', 'resist'], note: 'Deep indigo with pale resist lines.' },
  { id: 'gara-indigo', name: 'Gara indigo', colors: ['#24345f', '#c9d5ea', '#5a76b0', '#11182e', '#e9eef7'], region: 'West Africa', tradition: 'Gara tie-dye (Sierra Leone)', tags: ['gara', 'sierra leone', 'indigo', 'tie-dye'], note: 'Indigo gara as dyed in Makeni and Freetown.' },
  { id: 'gara-kola', name: 'Gara kola', colors: ['#7a3e1d', '#f0d9a8', '#b5652a', '#3d1d0c', '#e8b36b'], region: 'West Africa', tradition: 'Kola-nut dyed gara (Sierra Leone)', tags: ['gara', 'sierra leone', 'kola', 'brown', 'tie-dye', 'earth'], note: 'Warm browns and ochre from kola-nut dye.' },
  { id: 'country-cloth', name: 'Country cloth', colors: ['#efe6d2', '#24345f', '#3b2a1a', '#8c6a3f', '#c9b48f'], region: 'West Africa', tradition: 'Mende and Temne handwoven cotton (Sierra Leone, Liberia)', tags: ['country cloth', 'sierra leone', 'liberia', 'natural', 'indigo', 'handwoven'], note: 'Natural cotton with indigo and dark brown stripes.' },
  { id: 'bogolan-earth', name: 'Bogolan earth', colors: ['#3b2618', '#efe3c8', '#8a4b22', '#1a120c', '#c08a3e'], region: 'West Africa', tradition: 'Bamana bogolanfini mud cloth (Mali)', tags: ['bogolan', 'mud cloth', 'mali', 'earth', 'brown', 'neutral'], note: 'Dark mud-dyed ground with cream marks.' },
  { id: 'bogolan-rust', name: 'Bogolan rust', colors: ['#9b4a1f', '#f2e6cc', '#3b2618', '#5c2e12', '#d9a35a'], region: 'West Africa', tradition: 'Bamana bogolanfini mud cloth (Mali)', tags: ['bogolan', 'mud cloth', 'mali', 'rust', 'earth'], note: 'Rust-red variant with cream and dark brown.' },
  { id: 'ankara-sunset', name: 'Ankara sunset', colors: ['#e0662a', '#1d3b6b', '#f4c542', '#7a1f1f', '#f6ead2', '#2e7d4f'], region: 'West Africa', tradition: 'Wax print (Nigeria, Ghana, Togo, Côte d\'Ivoire)', tags: ['ankara', 'wax', 'orange', 'bright', 'bold'], note: 'Hot orange ground with navy, gold and maroon.' },
  { id: 'ankara-lagoon', name: 'Ankara lagoon', colors: ['#0f6e74', '#f28c6a', '#f6ead2', '#1b2a4a', '#e8b93b'], region: 'West Africa', tradition: 'Wax print', tags: ['ankara', 'wax', 'teal', 'coral'], note: 'Teal with coral, cream and gold.' },
  { id: 'ankara-market', name: 'Ankara market day', colors: ['#f4c542', '#c1272d', '#1f5c99', '#2b9348', '#111111', '#ffffff'], region: 'West Africa', tradition: 'Wax print', tags: ['ankara', 'wax', 'yellow', 'primary', 'bright'], note: 'Primary brights on yellow.' },
  { id: 'ankara-plum', name: 'Ankara plum and gold', colors: ['#4a1942', '#e2b13c', '#e86a92', '#f4ead5', '#1e6f5c'], region: 'West Africa', tradition: 'Wax print', tags: ['ankara', 'wax', 'purple', 'plum', 'gold'], note: 'Plum ground with gold, pink and emerald.' },
  { id: 'asooke-wedding', name: 'Aso-oke wedding gold', colors: ['#d8b25a', '#f5ecd7', '#7b1e3a', '#a88435', '#fff6e0'], region: 'West Africa', tradition: 'Yoruba aso-oke for weddings and owambe (Nigeria)', tags: ['aso-oke', 'wedding', 'gold', 'wine', 'owambe', 'metallic'], note: 'Champagne gold with wine, for gele, iro and fila.' },
  { id: 'asooke-coral', name: 'Aso-oke coral and teal', colors: ['#e2725b', '#0f6e74', '#f2d16b', '#fdf1e1', '#7b2f1e'], region: 'West Africa', tradition: 'Yoruba aso-oke (Nigeria)', tags: ['aso-oke', 'coral', 'teal', 'owambe'], note: 'Coral with teal and gold threads.' },
  { id: 'bazin-royal', name: 'Bazin royal blue', colors: ['#1f3c88', '#e2b13c', '#3a5cc7', '#f4ead5'], region: 'West Africa', tradition: 'Bazin riche (Mali, Senegal, Guinea)', tags: ['bazin', 'royal', 'blue', 'gold', 'boubou'], note: 'Polished royal blue with gold embroidery.' },
  { id: 'bazin-ivory', name: 'Bazin ivory', colors: ['#f1ead8', '#c9a85a', '#ffffff', '#8c7a55'], region: 'West Africa', tradition: 'Bazin riche', tags: ['bazin', 'white', 'ivory', 'gold', 'eid', 'jumma'], note: 'Ivory and gold for Friday prayers and Eid.' },
  { id: 'bazin-wine', name: 'Bazin wine', colors: ['#6b1d2f', '#d9b25f', '#8e2b44', '#f2e4c9'], region: 'West Africa', tradition: 'Bazin riche', tags: ['bazin', 'wine', 'burgundy', 'gold'], note: 'Deep wine with gold.' },
  { id: 'faso-stripes', name: 'Faso dan fani', colors: ['#f2ead6', '#1f5c99', '#c1272d', '#2b9348', '#e8b93b', '#111111'], region: 'West Africa', tradition: 'Faso dan fani handwoven cotton (Burkina Faso)', tags: ['faso dan fani', 'burkina', 'stripes', 'handwoven'], note: 'Bright stripes on natural cotton.' },
  { id: 'george-madras', name: 'George madras', colors: ['#7b1e3a', '#e8b93b', '#1f3c88', '#2b9348', '#f2ead6'], region: 'West Africa', tradition: 'George and madras wrappers (Niger Delta, Nigeria)', tags: ['george', 'madras', 'check', 'niger delta', 'igbo', 'ijaw'], note: 'Wine, gold and blue checks.' },
  { id: 'wedding-white', name: 'Wedding white and gold', colors: ['#fbf7ef', '#c9a85a', '#e9dcc0', '#8c7a55'], region: 'Pan-African', tradition: 'Lace and brocade for weddings', tags: ['white', 'gold', 'wedding', 'lace', 'bridal'], note: 'Soft white with gold for lace and brocade.' },
  { id: 'owambe-pastel', name: 'Owambe pastel', colors: ['#f3d6dc', '#9fc9b8', '#c8b6e2', '#e2b13c', '#fffaf2'], region: 'West Africa', tradition: 'Party colours (Nigeria)', tags: ['pastel', 'owambe', 'pink', 'mint', 'lilac'], note: 'Blush, mint and lilac with gold.' },
  { id: 'toghu-velvet', name: 'Toghu', colors: ['#111111', '#e63946', '#f4c542', '#2a9d8f', '#ffffff', '#f77f00'], region: 'Central Africa', tradition: 'Toghu embroidered velvet (Cameroon Grassfields)', tags: ['toghu', 'cameroon', 'black', 'embroidery', 'bright'], note: 'Black velvet with bright embroidery.' },
  { id: 'kuba-raffia', name: 'Kuba raffia', colors: ['#d8c49a', '#3b2618', '#8a4b22', '#1a120c', '#b08a52'], region: 'Central Africa', tradition: 'Kuba raffia cloth (DR Congo)', tags: ['kuba', 'raffia', 'congo', 'natural', 'earth'], note: 'Natural raffia with dark brown and rust.' },
  { id: 'kitenge-tropic', name: 'Kitenge tropical', colors: ['#2b9348', '#f4c542', '#f77f00', '#111111', '#ffffff', '#1f5c99'], region: 'East Africa', tradition: 'Kitenge and chitenge (Kenya, Tanzania, Zambia)', tags: ['kitenge', 'chitenge', 'green', 'bright', 'east africa'], note: 'Leaf green with sunflower and orange.' },
  { id: 'maasai-red', name: 'Maasai shuka red', colors: ['#c1121f', '#1f3c88', '#111111', '#ffffff', '#f4c542'], region: 'East Africa', tradition: 'Shuka cloth and beadwork (Kenya, Tanzania)', tags: ['maasai', 'shuka', 'red', 'check', 'beads'], note: 'Red with blue, black and white.' },
  { id: 'habesha', name: 'Habesha tibeb', colors: ['#fbf8f0', '#2b9348', '#f4c542', '#c1121f', '#1f3c88', '#c9a85a'], region: 'East Africa', tradition: 'Tibeb borders on habesha kemis (Ethiopia, Eritrea)', tags: ['habesha', 'tibeb', 'ethiopia', 'eritrea', 'white', 'border'], note: 'White cotton with a coloured woven border.' },
  { id: 'shweshwe-indigo', name: 'Shweshwe indigo', colors: ['#20376b', '#f4f4f0', '#5b7bbf', '#0f1d3d'], region: 'Southern Africa', tradition: 'Shweshwe discharge print (South Africa, Lesotho)', tags: ['shweshwe', 'indigo', 'blue', 'south africa', 'lesotho'], note: 'The classic blue and white.' },
  { id: 'shweshwe-brown', name: 'Shweshwe brown', colors: ['#5a3a22', '#f2e8d8', '#a7744a', '#2e1d10'], region: 'Southern Africa', tradition: 'Shweshwe discharge print', tags: ['shweshwe', 'brown', 'south africa'], note: 'Chocolate brown with cream.' },
  { id: 'shweshwe-red', name: 'Shweshwe red', colors: ['#a3202b', '#f6efe6', '#d65a5a', '#4d0f14'], region: 'Southern Africa', tradition: 'Shweshwe discharge print', tags: ['shweshwe', 'red', 'south africa'], note: 'Brick red with white.' },
  { id: 'ndebele-bright', name: 'Ndebele bright', colors: ['#f7f4ea', '#111111', '#e63946', '#f4c542', '#1f5c99', '#2b9348'], region: 'Southern Africa', tradition: 'Ndebele wall painting and beadwork (South Africa)', tags: ['ndebele', 'geometric', 'bright', 'black outline'], note: 'White with black outlines and primaries.' },
  { id: 'zulu-beads', name: 'Zulu beadwork', colors: ['#ffffff', '#111111', '#d62828', '#1d4e89', '#f4c542', '#2b9348', '#f78fb3'], region: 'Southern Africa', tradition: 'Zulu beadwork (South Africa)', tags: ['zulu', 'beads', 'beadwork', 'bright'], note: 'Bead colours on white.' },
  { id: 'tuareg-indigo', name: 'Sahara indigo', colors: ['#d9c3a0', '#1c2f5e', '#a0522d', '#0f1a36', '#efe3cc'], region: 'North Africa', tradition: 'Tagelmust indigo and desert sand (Niger, Mali, Algeria)', tags: ['tuareg', 'sahara', 'indigo', 'sand', 'desert'], note: 'Sand with indigo and terracotta.' },
  { id: 'zellige', name: 'Zellige', colors: ['#f4efe3', '#1b4f9c', '#1e7b5a', '#e3a530', '#b4432a'], region: 'North Africa', tradition: 'Zellige tilework (Morocco)', tags: ['zellige', 'morocco', 'blue', 'green', 'geometric'], note: 'Cobalt, emerald and saffron on white.' },
  { id: 'kaftan-jewel', name: 'Kaftan jewel', colors: ['#0e4d45', '#d4a017', '#7b1e3a', '#f2e4c9'], region: 'North Africa', tradition: 'Embroidered kaftans', tags: ['kaftan', 'emerald', 'gold', 'jewel'], note: 'Emerald and gold with garnet.' },
  { id: 'monochrome', name: 'Black and white', colors: ['#f7f4ea', '#111111', '#7a7a7a', '#000000'], region: 'Pan-African', tradition: 'Two-colour print', tags: ['black', 'white', 'monochrome', 'neutral'], note: 'For sketching a design before choosing colours.' },
];

export const paletteById = (id: string, extra: Palette[] = []) => [...PALETTES, ...extra].find((p) => p.id === id);

// ---------- colour helpers ----------

export function hexToRgb(hex: string): [number, number, number] {
  let h = hex.replace('#', '').trim();
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h.slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgbToHex([r, g, b]: [number, number, number] | number[]): string {
  const c = (x: number) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}

/** Relative luminance 0..1 (sRGB, WCAG). */
export function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((x) => {
    const s = x / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function mix(a: string, b: string, t: number): string {
  const A = hexToRgb(a);
  const B = hexToRgb(b);
  return rgbToHex([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t]);
}

export const darkest = (c: string[]) => [...c].sort((a, b) => luminance(a) - luminance(b))[0];
export const lightest = (c: string[]) => [...c].sort((a, b) => luminance(b) - luminance(a))[0];

export function isHexColor(s: string) {
  return /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(s.trim());
}
