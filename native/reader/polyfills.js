// pdf.js expects a newer browser than the oldest WebView the app can meet (its "legacy" build misses this one). Loaded before the
// reading code, in the page and in pdf.js's worker (reader-assets.mjs puts it at the top of the worker).
Promise.withResolvers ??= function () {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
};
