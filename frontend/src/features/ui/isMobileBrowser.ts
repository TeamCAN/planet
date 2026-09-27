export function isMobileBrowser() {
  const userAgentData = (navigator as Navigator & { userAgentData?: { mobile: boolean } }).userAgentData;
  if (userAgentData) return userAgentData.mobile;

  const userAgent = navigator.userAgent;
  // iPadOS Safari can identify itself as a desktop Mac browser.
  return /Android|iPhone|iPad|iPod|Mobile/i.test(userAgent) ||
    (/Macintosh/i.test(userAgent) && navigator.maxTouchPoints > 1);
}
