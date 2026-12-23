import * as MP from './vision_bundle.mjs';
const pageBase = new URL('../../', import.meta.url);
function rebase(p) {
  try {
    if (typeof p === 'string' && p.charAt(0) === '/') return new URL(p.slice(1), pageBase).href;
  } catch (e) {}
  return p;
}
export const FilesetResolver = Object.assign({}, MP.FilesetResolver, {
  forVisionTasks: function (basePath) { return MP.FilesetResolver.forVisionTasks(rebase(basePath)); },
});
export const HandLandmarker = Object.assign({}, MP.HandLandmarker, {
  createFromOptions: function (fileset, options) {
    try {
      if (options && options.baseOptions) {
        const b = Object.assign({}, options.baseOptions);
        if (b.modelAssetPath) b.modelAssetPath = rebase(b.modelAssetPath);
        if (b.wasmLoaderPath) b.wasmLoaderPath = rebase(b.wasmLoaderPath);
        if (b.wasmBinaryPath) b.wasmBinaryPath = rebase(b.wasmBinaryPath);
        options = Object.assign({}, options, { baseOptions: b });
      }
    } catch (e) {}
    return MP.HandLandmarker.createFromOptions(fileset, options);
  },
});
export * from './vision_bundle.mjs';