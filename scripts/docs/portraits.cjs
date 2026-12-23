/**
 * The people of the fictional company in the help screenshots, drawn here.
 *
 * No stock photos: nobody in the help is a real person, and an illustration
 * makes that obvious. `portrait( name )` returns a 480 × 480 SVG, and
 * scripts/docs-screenshots.cjs turns it into the PNG it uploads.
 */
'use strict';

const FACE = 'M80 96c0-34 18-54 40-54s40 20 40 54c0 34-19 60-40 60s-40-26-40-60z';

/** Hair behind the head, hair in front of it, and anything worn on the face. */
const LOOKS = {
  // Long dark hair, side parting.
  lucia: {
    bg: ['#dbeafe', '#93c5fd'], skin: '#f2c9a9', shade: '#e2b08c', hair: '#3b2a26', top: '#1e3a8a', collar: '#ffffff',
    back: 'M72 96c-4-44 20-66 48-66s54 20 49 66c-2 22 6 44 11 64-14 10-32 12-44 10H98c-14 3-30 1-40-8 8-20 16-42 14-66z',
    front: 'M78 100c0-28 10-38 30-46 12 8 34 10 44 16 8 6 10 18 10 32 8-34-6-66-42-68-34-2-52 28-42 66z',
  },
  // Short dark hair and a trimmed beard.
  andres: {
    bg: ['#e0f2fe', '#7dd3fc'], skin: '#eabf9b', shade: '#d6a57e', hair: '#2b211d', top: '#334155', collar: '#e2e8f0',
    front: 'M78 92c-4-34 12-58 44-58 30 0 46 22 40 58-3-12-6-18-10-24-18 2-42 0-56-8-8 6-14 16-18 32z',
    beard: 'M82 104c2 34 18 54 38 54s36-20 38-54c-6 14-12 18-20 18-6-4-30-4-36 0-8 0-14-4-20-18z',
  },
  // Big curls.
  carla: {
    bg: ['#fef3c7', '#fbbf24'], skin: '#c98f66', shade: '#b47a52', hair: '#2a1a14', top: '#be123c', collar: null,
    curls: [[78, 74, 22], [92, 50, 22], [120, 40, 24], [148, 50, 22], [162, 74, 22], [168, 100, 20], [72, 100, 20], [72, 124, 18], [168, 124, 18]],
    front: 'M78 94c-4-38 16-56 42-56s46 18 42 56c-8-18-22-24-42-24s-34 6-42 24z',
  },
  // Grey hair, glasses.
  tomas: {
    bg: ['#e2e8f0', '#94a3b8'], skin: '#efc7a6', shade: '#dbad88', hair: '#9ca3af', top: '#0f766e', collar: '#f1f5f9', glasses: true,
    front: 'M78 90c-4-30 12-52 42-52s46 22 42 52c-4-14-8-20-14-24-16-6-40-6-56 0-6 4-10 10-14 24z',
    moustache: 'M102 128c6-6 12-6 18-3 6-3 12-3 18 3-6 5-13 5-18 2-5 3-12 3-18-2z',
  },
  // Copper bob with a fringe.
  ines: {
    bg: ['#dcfce7', '#86efac'], skin: '#f7d6bf', shade: '#e8bb9e', hair: '#a4481f', top: '#365314', collar: '#ecfccb',
    back: 'M68 98c-4-42 20-66 52-66s56 24 52 66c-1 18 0 32 2 44-14 8-92 8-108 0 2-12 3-26 2-44z',
    front: 'M78 98c-6-34 12-60 42-60s48 26 42 60c-2-10-6-16-10-20-20 4-46 4-64 0-4 4-8 10-10 20z',
  },
  // Dark skin, close-cropped hair.
  marcos: {
    bg: ['#ede9fe', '#c4b5fd'], skin: '#8d5a3a', shade: '#784a2e', hair: '#1c1412', top: '#f59e0b', collar: null,
    front: 'M80 88c-4-32 14-50 40-50s44 18 40 50c-4-14-10-22-18-24-14-3-30-3-44 0-8 2-14 10-18 24z',
  },
  // Fair hair in a bun.
  elena: {
    bg: ['#fce7f3', '#f9a8d4'], skin: '#f6d2b8', shade: '#e6b797', hair: '#c79a4b', top: '#6d28d9', collar: '#f5f3ff',
    curls: [[120, 28, 17]],
    front: 'M78 96c-6-36 12-60 42-60s48 24 42 60c-4-18-12-28-24-32-12 6-34 8-46 6-6 6-11 14-14 26z',
  },
  // Light brown side part.
  bruno: {
    bg: ['#ffedd5', '#fdba74'], skin: '#f0c6a4', shade: '#dcab85', hair: '#6b4423', top: '#0369a1', collar: '#e0f2fe',
    front: 'M78 94c-6-36 10-58 40-60 34-2 50 24 44 60-4-14-8-22-14-28-16 4-34 2-48-6-10 8-18 18-22 34z',
  },
};

exports.names = Object.keys(LOOKS);

exports.portrait = (name) => {
  const p = LOOKS[name];
  const curls = (p.curls || []).map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${p.hair}"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="480" viewBox="0 0 240 240">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${p.bg[0]}"/><stop offset="1" stop-color="${p.bg[1]}"/></linearGradient></defs>
<rect width="240" height="240" fill="url(#g)"/>
<g transform="translate(0 14)">
${p.back ? `<path d="${p.back}" fill="${p.hair}"/>` : ''}${curls}
<path d="M34 240c2-42 34-54 66-62h40c32 8 64 20 66 62z" fill="${p.top}"/>
<path d="M102 140h36v34c0 12-36 12-36 0z" fill="${p.shade}"/>
${p.collar ? `<path d="M100 172l20 22 20-22 10 8-22 30h-16l-22-30z" fill="${p.collar}"/><path d="M103 170c8 12 26 12 34 0l-17 24z" fill="${p.shade}"/>` : `<path d="M98 176c8 20 36 20 44 0l-6-6h-32z" fill="${p.shade}"/>`}
${p.back ? '' : `<circle cx="79" cy="102" r="8" fill="${p.shade}"/><circle cx="161" cy="102" r="8" fill="${p.shade}"/>`}
<path d="${FACE}" fill="${p.skin}"/>
${p.beard ? `<path d="${p.beard}" fill="${p.hair}" opacity=".9"/>` : ''}
<path d="M96 88c4-3 10-3 14 0M130 88c4-3 10-3 14 0" fill="none" stroke="${p.hair}" stroke-width="3" stroke-linecap="round"/>
<circle cx="103" cy="99" r="3.6" fill="#1f2937"/><circle cx="137" cy="99" r="3.6" fill="#1f2937"/>
<path d="M120 102c-2 6-4 10-4 12 2 2 5 2 7 1" fill="none" stroke="${p.shade}" stroke-width="2.6" stroke-linecap="round"/>
${p.moustache ? `<path d="${p.moustache}" fill="${p.hair}"/>` : ''}
<path d="M107 131c7 7 19 7 26 0-6 13-20 13-26 0z" fill="#fff" stroke="#8b3a34" stroke-width="1.6" stroke-linejoin="round"/>
<circle cx="93" cy="118" r="7" fill="#e11d48" opacity=".09"/><circle cx="147" cy="118" r="7" fill="#e11d48" opacity=".09"/>
<path d="${p.front}" fill="${p.hair}"/>
${p.glasses ? '<g fill="none" stroke="#1f2937" stroke-width="3"><rect x="90" y="90" width="26" height="20" rx="8"/><rect x="124" y="90" width="26" height="20" rx="8"/><path d="M116 98h8M90 97l-9-2M150 97l9-2"/></g>' : ''}
</g>
</svg>`;
};

/** The logo of the fictional company: a chair inside a rounded square, and the name. */
exports.logo = () => `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="176" viewBox="0 0 320 88">
<rect x="4" y="8" width="72" height="72" rx="18" fill="#115e59"/>
<path d="M28 26v36M28 46h24M52 46v16M28 26c0-3 5-3 5 0v20" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
<text x="92" y="58" font-family="Georgia, 'DejaVu Serif', 'Liberation Serif', serif" font-size="42" font-weight="700" fill="#134e4a">Miralba</text>
</svg>`;

/** A 1200 × 300 banner for the campaign: words come from the caller. */
exports.banner = (title, subtitle) => `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="300" viewBox="0 0 1200 300">
<rect width="1200" height="300" fill="#134e4a"/>
<circle cx="1050" cy="60" r="190" fill="#0f766e"/><circle cx="1130" cy="260" r="120" fill="#f59e0b" opacity=".9"/>
<path d="M900 250v-130M900 180h90M990 180v70M900 120c0-14 20-14 20 0v60" fill="none" stroke="#fff" stroke-width="16" stroke-linecap="round" stroke-linejoin="round"/>
<text x="70" y="140" font-family="Georgia, 'DejaVu Serif', serif" font-size="68" font-weight="700" fill="#fff">${title}</text>
<text x="70" y="208" font-family="Arial, 'Liberation Sans', sans-serif" font-size="36" fill="#ccfbf1">${subtitle}</text>
</svg>`;
