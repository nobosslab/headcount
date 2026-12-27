// Use this stricter verdict only for a new run. Historical evidence stays dated.
// Require matched controls for the seven standard checks and a complete quiet log.
const names = ["fetch", "XMLHttpRequest", "WebSocket", "EventSource", "Beacon", "Image", "WebRTC"];
export function checkBrowserRecord({ good, directAddressDiffers, guard, elements, left, log, ways }) {
  return good === true && directAddressDiffers === true &&
    guard?.guard === true && guard?.policy === true &&
    elements?.frame === true && elements?.preconnect === true &&
    left?.rtc === "refused" && left.stunSent === false &&
    left.preconnect === "refused" && left.linkRefused === true && left.linkEvents === 0 &&
    left.worker === "refused" && left.early === 0 &&
    Array.isArray(ways) && ways.length === names.length && names.every(way => {
      const row = ways.find(w => w?.way === way);
      return row?.page?.way === way && row?.frame?.way === way &&
        row.page.state === "stopped" && row.frame.state === "out" &&
        log?.page?.[way] === 0 && Number.isSafeInteger(log?.frame?.[way]) && log.frame[way] > 0;
    });
}
