/*
 * icons.js: the icons of the interface, as SVG shapes.
 *
 * All but WhatsApp's mark come from Lucide (https://lucide.dev), the set the
 * website uses too, under this licence:
 *
 * ISC License
 *
 * Copyright (c) for portions of Lucide are held by Cole Bemis 2013-2022 as part of Feather (MIT). All other copyright (c) for Lucide are held by Lucide Contributors 2022.
 *
 * Permission to use, copy, modify, and/or distribute this software for any
 * purpose with or without fee is hereby granted, provided that the above
 * copyright notice and this permission notice appear in all copies.
 *
 * THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
 * WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
 * MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
 * ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
 * WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
 * ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
 * OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.
 */

const SHAPES = {
  'chevron-left': [['path', {d: 'm15 18-6-6 6-6'}]],
  'chevron-right': [['path', {d: 'm9 18 6-6-6-6'}]],
  'circle-alert': [['circle', {cx: '12', cy: '12', r: '10'}], ['line', {x1: '12', x2: '12', y1: '8', y2: '12'}], ['line', {x1: '12', x2: '12.01', y1: '16', y2: '16'}]],
  'circle-check': [['circle', {cx: '12', cy: '12', r: '10'}], ['path', {d: 'm9 12 2 2 4-4'}]],
  'clipboard-paste': [['path', {d: 'M15 2H9a1 1 0 0 0-1 1v2c0 .6.4 1 1 1h6c.6 0 1-.4 1-1V3c0-.6-.4-1-1-1Z'}], ['path', {d: 'M8 4H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2M16 4h2a2 2 0 0 1 2 2v2M11 14h10'}], ['path', {d: 'm17 10 4 4-4 4'}]],
  'download': [['path', {d: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4'}], ['polyline', {points: '7 10 12 15 17 10'}], ['line', {x1: '12', x2: '12', y1: '15', y2: '3'}]],
  'external-link': [['path', {d: 'M15 3h6v6'}], ['path', {d: 'M10 14 21 3'}], ['path', {d: 'M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6'}]],
  'eye': [['path', {d: 'M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z'}], ['circle', {cx: '12', cy: '12', r: '3'}]],
  'eye-off': [['path', {d: 'M9.88 9.88a3 3 0 1 0 4.24 4.24'}], ['path', {d: 'M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68'}], ['path', {d: 'M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61'}], ['line', {x1: '2', x2: '22', y1: '2', y2: '22'}]],
  'facebook': [['path', {d: 'M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z'}]],
  'file-archive': [['path', {d: 'M16 22h2a2 2 0 0 0 2-2V7l-5-5H6a2 2 0 0 0-2 2v18'}], ['path', {d: 'M14 2v4a2 2 0 0 0 2 2h4'}], ['circle', {cx: '10', cy: '20', r: '2'}], ['path', {d: 'M10 7V6'}], ['path', {d: 'M10 12v-1'}], ['path', {d: 'M10 18v-2'}]],
  'file-text': [['path', {d: 'M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z'}], ['path', {d: 'M14 2v4a2 2 0 0 0 2 2h4'}], ['path', {d: 'M10 9H8'}], ['path', {d: 'M16 13H8'}], ['path', {d: 'M16 17H8'}]],
  'folder-open': [['path', {d: 'm6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2'}]],
  'image': [['rect', {width: '18', height: '18', x: '3', y: '3', rx: '2', ry: '2'}], ['circle', {cx: '9', cy: '9', r: '2'}], ['path', {d: 'm21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21'}]],
  'images': [['path', {d: 'M18 22H4a2 2 0 0 1-2-2V6'}], ['path', {d: 'm22 13-1.296-1.296a2.41 2.41 0 0 0-3.408 0L11 18'}], ['circle', {cx: '12', cy: '8', r: '2'}], ['rect', {width: '16', height: '16', x: '6', y: '2', rx: '2'}]],
  'infinity': [['path', {d: 'M12 12c-2-2.67-4-4-6-4a4 4 0 1 0 0 8c2 0 4-1.33 6-4Zm0 0c2 2.67 4 4 6 4a4 4 0 0 0 0-8c-2 0-4 1.33-6 4Z'}]],
  'info': [['circle', {cx: '12', cy: '12', r: '10'}], ['path', {d: 'M12 16v-4'}], ['path', {d: 'M12 8h.01'}]],
  'instagram': [['rect', {width: '20', height: '20', x: '2', y: '2', rx: '5', ry: '5'}], ['path', {d: 'M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z'}], ['line', {x1: '17.5', x2: '17.51', y1: '6.5', y2: '6.5'}]],
  'link-2': [['path', {d: 'M9 17H7A5 5 0 0 1 7 7h2'}], ['path', {d: 'M15 7h2a5 5 0 1 1 0 10h-2'}], ['line', {x1: '8', x2: '16', y1: '12', y2: '12'}]],
  'lock': [['rect', {width: '18', height: '11', x: '3', y: '11', rx: '2', ry: '2'}], ['path', {d: 'M7 11V7a5 5 0 0 1 10 0v4'}]],
  'log-in': [['path', {d: 'M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4'}], ['polyline', {points: '10 17 15 12 10 7'}], ['line', {x1: '15', x2: '3', y1: '12', y2: '12'}]],
  'log-out': [['path', {d: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4'}], ['polyline', {points: '16 17 21 12 16 7'}], ['line', {x1: '21', x2: '9', y1: '12', y2: '12'}]],
  'mail': [['rect', {width: '20', height: '16', x: '2', y: '4', rx: '2'}], ['path', {d: 'm22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7'}]],
  'maximize-2': [['polyline', {points: '15 3 21 3 21 9'}], ['polyline', {points: '9 21 3 21 3 15'}], ['line', {x1: '21', x2: '14', y1: '3', y2: '10'}], ['line', {x1: '3', x2: '10', y1: '21', y2: '14'}]],
  'music': [['path', {d: 'M9 18V5l12-2v13'}], ['circle', {cx: '6', cy: '18', r: '3'}], ['circle', {cx: '18', cy: '16', r: '3'}]],
  'play': [['polygon', {points: '6 3 20 12 6 21 6 3'}]],
  'refresh-cw': [['path', {d: 'M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8'}], ['path', {d: 'M21 3v5h-5'}], ['path', {d: 'M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16'}], ['path', {d: 'M8 16H3v5'}]],
  'search': [['circle', {cx: '11', cy: '11', r: '8'}], ['path', {d: 'm21 21-4.3-4.3'}]],
  'square': [['rect', {width: '18', height: '18', x: '3', y: '3', rx: '2'}]],
  'triangle-alert': [['path', {d: 'm21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3'}], ['path', {d: 'M12 9v4'}], ['path', {d: 'M12 17h.01'}]],
  'user': [['path', {d: 'M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2'}], ['circle', {cx: '12', cy: '7', r: '4'}]],
  'video': [['path', {d: 'm16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5'}], ['rect', {x: '2', y: '6', width: '14', height: '12', rx: '2'}]],
  'x': [['path', {d: 'M18 6 6 18'}], ['path', {d: 'm6 6 12 12'}]],
  'youtube': [['path', {d: 'M2.5 17a24.12 24.12 0 0 1 0-10 2 2 0 0 1 1.4-1.4 49.56 49.56 0 0 1 16.2 0A2 2 0 0 1 21.5 7a24.12 24.12 0 0 1 0 10 2 2 0 0 1-1.4 1.4 49.55 49.55 0 0 1-16.2 0A2 2 0 0 1 2.5 17'}], ['path', {d: 'm10 15 5-3-5-3z'}]],
};

const WHATSAPP = 'M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38a9.9 9.9 0 0 0 4.74 1.21h.01c5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.82 9.82 0 0 0 12.04 2Zm0 18.15h-.01a8.2 8.2 0 0 1-4.18-1.15l-.3-.18-3.12.82.83-3.04-.2-.31a8.22 8.22 0 0 1-1.26-4.38c0-4.54 3.7-8.24 8.25-8.24 2.2 0 4.27.86 5.83 2.42a8.18 8.18 0 0 1 2.41 5.83c0 4.54-3.7 8.23-8.25 8.23Zm4.52-6.16c-.25-.12-1.47-.72-1.69-.81-.23-.08-.39-.12-.56.13-.17.24-.64.81-.78.97-.14.17-.29.19-.54.06-.25-.12-1.05-.39-1.99-1.23-.74-.66-1.23-1.47-1.38-1.72-.14-.25-.02-.38.11-.5.11-.11.25-.29.37-.43.13-.15.17-.25.25-.42.08-.17.04-.31-.02-.43-.06-.13-.56-1.35-.77-1.85-.2-.48-.41-.42-.56-.43h-.48c-.17 0-.43.06-.66.31-.22.25-.86.85-.86 2.07 0 1.22.89 2.4 1.01 2.56.12.17 1.75 2.67 4.23 3.74.59.26 1.05.41 1.41.52.59.19 1.13.16 1.56.1.48-.07 1.47-.6 1.67-1.18.21-.58.21-1.07.14-1.18-.06-.1-.22-.16-.47-.28Z';

const NS = 'http://www.w3.org/2000/svg';
const shape = (tag, attributes) => {
  const node = document.createElementNS(NS, tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  return node;
};

/** An icon as decoration: whatever it stands next to has to say the same in words. */
export function icon(name, className = '') {
  const isMark = name === 'whatsapp';
  const svg = shape('svg', {
    viewBox: '0 0 24 24',
    class: `icon ${className}`.trim(),
    'aria-hidden': 'true',
    ...(isMark ? { fill: 'currentColor' } : { fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }),
  });
  svg.append(...(isMark ? [shape('path', { d: WHATSAPP })] : SHAPES[name].map(([tag, attributes]) => shape(tag, attributes))));
  return svg;
}
