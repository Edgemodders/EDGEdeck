// esbuild bundles a .css file as its text (esbuild.mjs, `loader`).
declare module "*.css" {
  const text: string;
  export default text;
}
