export function isMobileBrowser() {
  const userAgentData = (navigator as Navigator & { userAgentData?: { mobile: boolean } }).userAgentData;
  const userAgent = navigator.userAgent;
  // UA-CH reports mobile=false for tablets and "request desktop site", so it can only confirm, never rule out.
  // iPadOS Safari can identify itself as a desktop Mac browser.
  // Touch laptops keep a hover-capable primary pointer, so require both coarse and no-hover.
  return Boolean(userAgentData?.mobile) || /Android|iPhone|iPad|iPod|Mobile/i.test(userAgent) ||
    (/Macintosh/i.test(userAgent) && navigator.maxTouchPoints > 1) ||
    (navigator.maxTouchPoints > 0 && window.matchMedia('(pointer: coarse) and (hover: none)').matches);
}
