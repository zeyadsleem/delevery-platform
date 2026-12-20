// Fontsource subset stylesheets and the preloaded woff2 asset URLs
// (imported in src/routes/+layout.svelte). Vite bundles both.
declare module '@fontsource/ibm-plex-sans-arabic/*.css';
declare module '@fontsource/ibm-plex-mono/*.css';
declare module '*.woff2?url' {
	const src: string;
	export default src;
}
