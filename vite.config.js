import { defineConfig } from 'vite';

/**
 * DEV ONLY: receives the reports sent by src/devLog.js and prints them in the
 * dev server's terminal, so we can see what the app is doing in any browser
 * that has it open. Not part of the production build.
 */
function devLogPlugin() {
  return {
    name: 'air-draw-dev-log',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__airdraw-log', (req, res) => {
        let body = '';
        req.on('data', (chunk) => {
          body += chunk;
          if (body.length > 10000) req.destroy(); // a log line, never anything big
        });
        req.on('end', () => {
          console.log(`[air-draw] ${body}`);
          res.statusCode = 204;
          res.end();
        });
      });
    },
  };
}

export default defineConfig({
  // Relative asset paths so the build works from a GitHub Pages sub-path
  // (https://<user>.github.io/<repo>/) without hard-coding the repo name.
  base: './',
  plugins: [devLogPlugin()],
  test: {
    environment: 'node',
  },
});
