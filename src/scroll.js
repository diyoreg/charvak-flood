import { clamp } from './geo.js';

// Своя полоса прокрутки. Системная тянется на всю высоту окна и заходит на скруглённые углы, а эта ездит только по прямой части края.
export function scroller(s) {
  const box = s.parentElement, b = document.createElement('i'); b.className = 'sb'; b.hidden = true; box.append(b); let from = 0, run = 0, y0 = 0, s0 = 0;
  const go = () => { b.style.transform = `translateY(${from + run * clamp(s.scrollTop / Math.max(1, s.scrollHeight - s.clientHeight), 0, 1)}px)`; };
  const lay = () => {
    const h = s.clientHeight, all = s.scrollHeight; b.hidden = !h || all <= h + 1; if (b.hidden) return; const c = getComputedStyle(box), top = Math.max(4, parseFloat(c.borderTopRightRadius) - s.offsetTop), end = Math.max(4, parseFloat(c.borderBottomRightRadius) - (box.clientHeight - s.offsetTop - h)), len = Math.max(28, ((h - top - end) * h) / all);
    from = s.offsetTop + top; run = Math.max(0, h - top - end - len); b.style.height = len + 'px'; go();
  };
  s.addEventListener('scroll', go, { passive: true }); new ResizeObserver(lay).observe(s); new MutationObserver(lay).observe(s, { childList: true });
  b.onpointerdown = (e) => { b.setPointerCapture(e.pointerId); y0 = e.clientY; s0 = s.scrollTop; e.preventDefault(); }; b.onpointermove = (e) => { if (b.hasPointerCapture(e.pointerId) && run) s.scrollTop = s0 + ((e.clientY - y0) / run) * (s.scrollHeight - s.clientHeight); };
}
