const fs = require('fs');
const path = require('path');

const distDir = path.join(__dirname, '..', 'dist');

if (!fs.existsSync(distDir)) {
  console.error('dist directory does not exist. Run "expo export --platform web" first.');
  process.exit(1);
}

// 1. Create .nojekyll so GitHub Pages does not ignore _expo directory
const nojekyllPath = path.join(distDir, '.nojekyll');
fs.writeFileSync(nojekyllPath, '');
console.log('Created .nojekyll in dist/');

// 2. Ensure questions.json and charak_questions.csv are copied to dist/
const publicQuestionsPath = path.join(__dirname, '..', 'public', 'questions.json');
if (fs.existsSync(publicQuestionsPath)) {
  fs.copyFileSync(publicQuestionsPath, path.join(distDir, 'questions.json'));
  const distDataDir = path.join(distDir, 'data');
  if (!fs.existsSync(distDataDir)) fs.mkdirSync(distDataDir, { recursive: true });
  fs.copyFileSync(publicQuestionsPath, path.join(distDataDir, 'questions.json'));
  console.log('Copied questions.json to dist/ and dist/data/');
}

const csvQuestionsPath = path.join(__dirname, 'charak_questions.csv');
if (fs.existsSync(csvQuestionsPath)) {
  fs.copyFileSync(csvQuestionsPath, path.join(distDir, 'charak_questions.csv'));
  console.log('Copied charak_questions.csv to dist/');
}

// 2b. Ensure index.css is copied to dist/
const srcCssPath = path.join(__dirname, '..', 'src', 'index.css');
if (fs.existsSync(srcCssPath)) {
  fs.copyFileSync(srcCssPath, path.join(distDir, 'index.css'));
  console.log('Copied index.css to dist/');
}

// 3. Fix index.html paths and inject cache-busting, viewport & overflow lock
const indexPath = path.join(distDir, 'index.html');
if (fs.existsSync(indexPath)) {
  let html = fs.readFileSync(indexPath, 'utf8');
  
  // Replace absolute /_expo/ with ./_expo/
  html = html.replace(/src="\/_expo\//g, 'src="./_expo/');
  html = html.replace(/href="\/_expo\//g, 'href="./_expo/');
  html = html.replace(/src="\//g, 'src="./');

  // Replace default viewport with mobile overflow-locked viewport
  html = html.replace(
    /<meta name="viewport"[^>]*>/i,
    '<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />'
  );

  // Cache busting meta tags to prevent stale cached bundles
  const cacheBustMeta = `
    <meta http-equiv="Cache-Control" content="no-cache, no-store, must-revalidate" />
    <meta http-equiv="Pragma" content="no-cache" />
    <meta http-equiv="Expires" content="0" />
    <link rel="stylesheet" href="./index.css" />
    <style id="global-overflow-lock">
      html, body, #root {
        overflow-x: hidden !important;
        max-width: 100vw !important;
        width: 100% !important;
        box-sizing: border-box !important;
        margin: 0 !important;
        padding: 0 !important;
        -webkit-text-size-adjust: 100%;
      }
      *, *:before, *:after {
        box-sizing: border-box !important;
      }
      body {
        position: relative;
        overflow-x: hidden !important;
        -webkit-overflow-scrolling: touch;
      }
      #root > div {
        max-width: 100vw !important;
        overflow-x: hidden !important;
        width: 100% !important;
      }
    </style>
    <script>
      // Clear any legacy service workers that might cache outdated bundles
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.getRegistrations().then(function(registrations) {
          for (var i = 0; i < registrations.length; i++) {
            registrations[i].unregister();
          }
        });
      }
    </script>
  `;
  if (!html.includes('http-equiv="Cache-Control"')) {
    html = html.replace('<head>', `<head>${cacheBustMeta}`);
  }

  // Append timestamp cache-buster query parameter to bundled JavaScript
  const buildTimestamp = Date.now();
  html = html.replace(/(\.js)(" defer)/g, `$1?v=${buildTimestamp}$2`);
  
  fs.writeFileSync(indexPath, html);
  console.log(`Fixed asset paths, viewport, overflow-lock, and cache-buster (?v=${buildTimestamp}) in dist/index.html`);

  // 4. Create 404.html as a duplicate of index.html for SPA fallback
  const notFoundPath = path.join(distDir, '404.html');
  fs.writeFileSync(notFoundPath, html);
  console.log('Created dist/404.html for GitHub Pages SPA routing');
}

console.log('GitHub Pages preparation completed successfully!');
