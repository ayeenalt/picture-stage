window.STAGE_ID = 'colors-shapes';
window.STAGE_TITLE = 'Colors & Shapes Stage';
window.STAGE_CATEGORIES = [
  { id: 'colors', label: 'Colors', icon: '🎨', color: '#5a8bd8' },
  { id: 'shapes', label: 'Shapes', icon: '🔷', color: '#8b6ac8' }
];

const toSvgDataUri = (svg) => `data:image/svg+xml,${encodeURIComponent(svg)}`;
const cardSvg = (name, visual) => toSvgDataUri(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 170"><rect x="3" y="3" width="234" height="164" rx="18" fill="#fffefa" stroke="#e5ece6" stroke-width="6"/>${visual}<text x="120" y="151" text-anchor="middle" font-family="Arial,sans-serif" font-size="21" font-weight="700" fill="#34463b">${name}</text></svg>`
);

const colors = [
  ['Red', '#e84c4c'], ['Orange', '#f28b32'], ['Yellow', '#f2cb38'],
  ['Green', '#42a66b'], ['Blue', '#3786e8'], ['Purple', '#8b63c7'],
  ['Pink', '#e978a7'], ['Brown', '#95633f'], ['Black', '#30343b'],
  ['White', '#ffffff'], ['Gray', '#969da3'], ['Gold', '#d8aa35']
];

window.CARD_CATALOG = colors.map(([name, color]) => ({
  name,
  category: 'colors',
  src: cardSvg(name, `<rect x="70" y="23" width="100" height="91" rx="15" fill="${color}" stroke="#34463b" stroke-width="4"/>`)
}));

const shapes = [
  ['Circle', '<circle cx="120" cy="68" r="43" fill="#e84c4c"/>'],
  ['Square', '<rect x="77" y="25" width="86" height="86" rx="4" fill="#3786e8"/>'],
  ['Triangle', '<polygon points="120,21 169,111 71,111" fill="#f2cb38"/>'],
  ['Rectangle', '<rect x="61" y="39" width="118" height="60" rx="5" fill="#42a66b"/>'],
  ['Oval', '<ellipse cx="120" cy="68" rx="57" ry="37" fill="#e978a7"/>'],
  ['Diamond', '<polygon points="120,19 170,68 120,117 70,68" fill="#8b63c7"/>'],
  ['Star', '<polygon points="120,17 134,51 170,53 143,76 152,112 120,92 88,112 97,76 70,53 106,51" fill="#f28b32"/>'],
  ['Heart', '<path d="M120 112 76 71C49 45 87 18 108 43l12 13 12-13c22-25 59 2 32 28z" fill="#e84c4c"/>'],
  ['Crescent', '<path d="M145 25a47 47 0 1 0 0 86 39 39 0 0 1 0-86z" fill="#3786e8"/>'],
  ['Hexagon', '<polygon points="88,23 152,23 184,68 152,113 88,113 56,68" fill="#42a66b"/>']
];

window.CARD_CATALOG.push(...shapes.map(([name, visual]) => ({
  name,
  category: 'shapes',
  src: cardSvg(name, visual)
})));
