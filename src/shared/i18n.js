'use strict';
/*
 * Greek for the Scout and the Save Editor. The windows are written in English; when the language is Greek, every piece of text
 * that appears in the page (text nodes, titles, placeholders) is looked up here: first as a whole line (not case sensitive),
 * then by the patterns that hold numbers or names. What has no translation stays English (football terms, names of players).
 * Switching back to English puts the original texts back.
 */
(() => {
  const dict = new Map(), patterns = [];
  let lang = 'en', busy = false, observer = null;
  const norm = (s) => s.trim().replace(/\s+/g, ' ').toLowerCase();
  function add(entries, pats) {
    for (const [en, el] of Object.entries(entries || {})) dict.set(norm(en), el);
    for (const p of pats || []) patterns.push(p);
  }
  /** one line of text -> Greek (or the same line) */
  function line(s) {
    const t = s.trim();
    if (!t) return s;
    const hit = dict.get(norm(t));
    let out = hit;
    if (out === undefined) {
      for (const [re, fn] of patterns) { const m = re.exec(t); if (m) { out = typeof fn === 'function' ? fn(...m.slice(1)) : t.replace(re, fn); break; } }
    }
    if (out === undefined) return s;
    const lead = s.match(/^\s*/)[0], tail = s.match(/\s*$/)[0];
    return lead + out + tail;
  }
  const tr = (s) => (lang === 'el' && s ? String(s).split('\n').map(line).join('\n') : s);

  const ATTRS = ['title', 'placeholder', 'aria-label'];
  function fixNode(n) {
    if (n.nodeType === 3) {
      const p = n.parentNode;
      if (p && /^(SCRIPT|STYLE)$/.test(p.nodeName)) return;
      if (n.__en === undefined || (n.__el !== n.nodeValue && n.__en !== n.nodeValue)) n.__en = n.nodeValue;   // new text from the page
      const v = lang === 'el' ? tr(n.__en) : n.__en;
      if (n.nodeValue !== v) { n.nodeValue = v; }
      n.__el = v;
    } else if (n.nodeType === 1) {
      for (const a of ATTRS) {
        if (!n.hasAttribute(a)) continue;
        const key = '__en_' + a, cur = n.getAttribute(a);
        if (n[key] === undefined || (n[key + 'El'] !== cur && n[key] !== cur)) n[key] = cur;
        const v = lang === 'el' ? tr(n[key]) : n[key];
        if (cur !== v) n.setAttribute(a, v);
        n[key + 'El'] = v;
      }
      if (n.nodeName === 'OPTION' || n.nodeName === 'BUTTON') { /* their text is a text node */ }
      for (const c of n.childNodes) fixNode(c);
    }
  }
  function run(root) { busy = true; try { fixNode(root || document.body); } finally { busy = false; } }
  function start() {
    if (observer) return;
    observer = new MutationObserver((muts) => {
      if (busy) return;
      busy = true;
      try {
        for (const m of muts) {
          if (m.type === 'childList') for (const n of m.addedNodes) fixNode(n);
          else if (m.type === 'characterData') fixNode(m.target);
          else if (m.type === 'attributes') fixNode(m.target);
        }
      } finally { busy = false; }
    });
    observer.observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }
  function setLang(l) {
    lang = l === 'el' ? 'el' : 'en';
    document.documentElement.lang = lang;
    run(document.documentElement);
    document.title = lang === 'el' ? (tr(document.documentElement.__enTitle || (document.documentElement.__enTitle = document.title))) : (document.documentElement.__enTitle || document.title);
  }
  window.I18N = { add, tr, setLang, start, run, get lang() { return lang; } };
  document.addEventListener('DOMContentLoaded', start);
})();
