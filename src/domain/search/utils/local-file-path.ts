// A path on this computer, typed or pasted into the search box, and the file
// URL that opens it.

// "/Users/me/a.html". A slash command has no second slash, so "/set" and
// "/mode" stay commands.
const POSIX_PATH = /^\/[^/\s]+\//;
// "C:\Users\me\a.pdf" or "C:/Users/me/a.pdf".
const WINDOWS_PATH = /^[a-z]:[\\/](?![\\/])/i;

// The path as the system writes it, or '' when the input is none. Windows
// copies a path in quotes, and a file dropped on a terminal gets a backslash
// before each space.
function readLocalFilePath(input: unknown): string {
  const path = String(input || '').trim().replace(/^(["'])(.*)\1$/, '$2').trim();
  if (WINDOWS_PATH.test(path)) {
    return path;
  }
  return POSIX_PATH.test(path) ? path.replace(/\\(.)/g, '$1') : '';
}

// The file URL of a local path, or ''. "%", "?" and "#" belong to file names
// here, so they are escaped instead of starting an escape, a query or a hash.
function getLocalFileUrl(input: unknown): string {
  const path = readLocalFilePath(input);
  if (!path) {
    return '';
  }
  const pathname = path.replace(/\\/g, '/').replace(/[%?#]/g, encodeURIComponent);
  return new URL(`file://${pathname.startsWith('/') ? '' : '/'}${pathname}`).href;
}

export { getLocalFileUrl, readLocalFilePath };
