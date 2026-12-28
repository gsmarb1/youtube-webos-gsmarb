// Luna service calls through PalmServiceBridge, where the TV exposes it.
// The app runs in netcast mode (appinfo.json), which hides the bridge on
// webOS 25 and newer; older sets still expose it. Every call is therefore
// best effort: no bridge, no call, and the caller says so plainly.

// Bridges with a call in flight: a bridge collected before its answer
// arrives drops the answer, so each stays referenced until it is done.
const liveBridges = [];

/** Whether this TV lets the app reach Luna services at all. */
export function hasLunaBridge() {
  return typeof window !== 'undefined' && typeof window.PalmServiceBridge === 'function';
}

/**
 * Calls the Luna service at `uri` with `params`; `onResponse(res)` gets each
 * answer as an object (a non-JSON answer comes as {}). The call is dropped
 * after the first answer unless `keep(res)` says more are coming (a
 * subscription). Returns the bridge, or null when there is no bridge or the
 * call would not start.
 */
export function lunaCall(uri, params, onResponse, keep) {
  if (!hasLunaBridge()) return null;
  let bridge = null;
  /** Lets go of the bridge once its call is done. */
  const release = () => {
    const i = liveBridges.indexOf(bridge);
    if (i !== -1) liveBridges.splice(i, 1);
  };
  try {
    // Serialized first: params that cannot be serialized make no bridge.
    const payload = JSON.stringify(params);
    bridge = new window.PalmServiceBridge();
    liveBridges.push(bridge);
    /** Hands each service answer to the caller as an object. */
    bridge.onservicecallback = (msg) => {
      let res = null;
      try {
        res = JSON.parse(msg);
      } catch {
        /* not JSON */
      }
      if (!res || typeof res !== 'object') res = {};
      if (!keep || !keep(res)) release();
      if (onResponse) onResponse(res);
    };
    bridge.call(uri, payload);
    return bridge;
  } catch {
    release();
    return null;
  }
}
