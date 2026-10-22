// Builds the password-protected site from the unencrypted reports in src/.
//
//   npm run preview   stage the site in build/ (unencrypted) and serve it locally
//   npm run build     stage, check the password against the live site, encrypt,
//                     and write index.html + tiktok/ ready to commit
//
// src/ and build/ are gitignored: they hold unencrypted content and must never
// be committed, because this repository is public.

import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(ROOT, "src");
const BUILD = path.join(ROOT, "build");
const STATICRYPT = path.join(ROOT, "node_modules", ".bin", "staticrypt");

const JOURNEY_SRC = path.join(SRC, "journey-report.html");
const TIKTOK_SRC = path.join(SRC, "tiktok");
const TIKTOK_DIR = "tiktok";

const JOURNEY_TITLE = "The EU to UK Irregular Migration Pipeline";
const TIKTOK_TITLE = "TikTok reactions to the UK–France pilot";

// The journey report's look (colours, type, floating sidebar), applied to the
// TikTok report.
const TIKTOK_THEME = path.join(ROOT, "theme", "tiktok.css");
const SIDEBAR_JS = path.join(ROOT, "theme", "sidebar.js");

// Password page settings (same as the original README command).
const TEMPLATE = path.join(ROOT, "password_template.html");
const TEMPLATE_TITLE = "Migration Data Analysis";
const TEMPLATE_COLOR_PRIMARY = "#E5E7EB";
const TEMPLATE_COLOR_SECONDARY = "#FFFFFF";

const ENCRYPTED_MARKER = "staticryptEncryptedMsgUniqueVariableName";

// Added to every page of both reports: jumps to the #section in the URL once the
// page is decrypted (staticrypt writes it with document.write, so the browser
// doesn't), and shows a "Back to …" button after following a link.
const NAVIGATION_JS = path.join(ROOT, "theme", "navigation.js");

const IMAGE_TYPES = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".svg": "image/svg+xml", ".webp": "image/webp" };

// ---------------------------------------------------------------------------
// Staging: build/ gets every page with links, images and fixes applied

function stage() {
    if (!fs.existsSync(JOURNEY_SRC)) fail(`Missing ${rel(JOURNEY_SRC)} (the unencrypted journey report).`);
    if (!fs.existsSync(path.join(TIKTOK_SRC, "index.html"))) fail(`Missing ${rel(TIKTOK_SRC)}/index.html (the TikTok report folder).`);

    fs.rmSync(BUILD, { recursive: true, force: true });
    fs.mkdirSync(BUILD, { recursive: true });

    const removed = [];

    // Journey report: one self-contained page at the site root.
    let journey = read(JOURNEY_SRC);
    journey = addJourneyLinks(journey);
    journey = prepareHtml(journey, JOURNEY_SRC, removed);
    write(path.join(BUILD, "index.html"), journey);

    // TikTok report: only the HTML pages are published. Data files (JSON, TXT,
    // ZIP) cannot be password-protected, so they are left out and links to them
    // removed; images are embedded into the pages so they are encrypted too.
    const skipped = [];
    const theme = `<style>${read(TIKTOK_THEME)}</style>`;
    for (const file of walk(TIKTOK_SRC)) {
        const relPath = path.relative(TIKTOK_SRC, file);
        if (!/\.html?$/i.test(file)) {
            skipped.push(relPath);
            continue;
        }
        let html = read(file);
        // After the page's own styles, so the theme wins.
        const lastStyle = html.lastIndexOf("</style>");
        if (lastStyle === -1) fail(`No <style> found in tiktok/${relPath}; can't apply the theme.`);
        html = html.slice(0, lastStyle + "</style>".length) + theme + html.slice(lastStyle + "</style>".length);
        if (relPath === "index.html" || relPath === "report.html") html = addTiktokLinks(html, relPath);
        html = prepareHtml(html, file, removed);
        write(path.join(BUILD, TIKTOK_DIR, relPath), html);
    }

    checkLocalLinks();

    const pages = walk(BUILD).length;
    console.log(`Staged ${pages} pages in build/ (journey report + ${pages - 1} TikTok pages).`);
    console.log(`Left out ${skipped.length} non-HTML files from src/tiktok (data files, ZIP, images now embedded).`);
    if (removed.length) {
        const counts = {};
        for (const href of removed) {
            const kind = path.extname(href).toLowerCase() || href;
            counts[kind] = (counts[kind] || 0) + 1;
        }
        console.log(`Removed ${removed.length} links to unpublished files: ${Object.entries(counts).map(([k, n]) => `${n} × ${k}`).join(", ")}.`);
    }
}

function addJourneyLinks(html) {
    const css =
        "<style>/* companion report links */" +
        ".companion-link{display:inline-block;margin-top:18px;padding:8px 14px;border:1px solid rgba(255,255,255,.7);border-radius:6px;color:#fff;font-weight:600;font-size:.9em;text-decoration:none}" +
        ".companion-link:hover{background:#fff;color:var(--blue)}" +
        ".sidebar-companion{margin-top:22px}" +
        ".sidebar-companion a{display:block;padding:4px 8px;color:var(--blue);font-weight:700;font-size:.86em;line-height:1.35;text-decoration:none}" +
        ".sidebar-companion a:hover{text-decoration:underline}" +
        "</style>";
    html = insertOnce(html, "</head>", css + "</head>", "journey report <head>");
    html = insertOnce(
        html,
        /(<div class="date">[\s\S]*?<\/div>)/,
        `$1\n      <a class="companion-link" href="${TIKTOK_DIR}/">Companion report: ${TIKTOK_TITLE} →</a>`,
        "journey report hero (date line)"
    );
    html = insertOnce(
        html,
        "</ul></div></aside>",
        `</ul><div class="sidebar-companion"><div class="sidebar-title">Companion report</div><a href="${TIKTOK_DIR}/">${TIKTOK_TITLE} →</a></div></div></aside>`,
        "journey report sidebar"
    );
    return html;
}

// The TikTok report's main page (index.html, and its duplicate report.html):
// companion links, the organisations' logos, quote boxes, and the journey
// report's floating sidebar and contents list. Styled by theme/tiktok.css.
function addTiktokLinks(html, relPath) {
    const where = `tiktok/${relPath}`;
    // index.html and report.html are the same page, so jump within it rather
    // than reloading the other copy.
    html = html.replace(/href="(?:index|report)\.html#/g, 'href="#');
    html = insertOnce(
        html,
        "</header>",
        `<a class="companion-link" href="../">Companion report: ${JOURNEY_TITLE} →</a></header>`,
        `${where} header`
    );
    html = insertOnce(
        html,
        "</footer>",
        ` · Companion report: <a href="../">${JOURNEY_TITLE}</a></footer>`,
        `${where} footer`
    );
    html = addLogos(html, where);
    html = boxQuotes(html);
    return addSidebar(html, where);
}

// The organisations' logos, top right of the header as in the journey report
// (taken from the journey report so the two always match).
function addLogos(html, where) {
    const logos = read(JOURNEY_SRC).match(/<div class="logos">[\s\S]*?<\/div>/);
    if (!logos) fail("Couldn't find the logos in src/journey-report.html.");
    html = insertOnce(html, "<header>", '<header><div class="hero-grid"><div class="hero-text">', `${where} header`);
    return insertOnce(html, "</header>", `</div>${logos[0]}</div></header>`, `${where} header`);
}

// A paragraph that is just a quote and its source ("“…” Translated commenter,
// C134.") becomes a quote box.
function boxQuotes(html) {
    return html.replace(/<p>\s*(“[^”]*”)\s*([\s\S]*?)\s*<\/p>/g, (match, quote, source) => {
        if (quote.includes("</p>") || source.replace(/<[^>]+>/g, "").length > 120) return match;
        source = source.replace(/\.$/, "");
        return `<figure class="quote-box"><blockquote>${quote}</blockquote>${source ? `<figcaption>${source}</figcaption>` : ""}</figure>`;
    });
}

// Wraps <main> in the journey report's layout: a floating "On this page"
// sidebar listing each section (h2) and its sub-headings (h3). The row of
// section links in the summary becomes the same list, as the journey report's
// "Contents".
function addSidebar(html, where) {
    const start = html.indexOf("<main>");
    const end = html.indexOf("</main>");
    if (start === -1 || end === -1) fail(`Couldn't find the <main> content in the ${where}. Has the report's layout changed?`);

    const ids = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
    const entries = [];
    let sectionId = null;
    let sectionHasHeading = false;
    let main = html.slice(start + "<main>".length, end).replace(
        /<section\b[^>]*\bid="([^"]+)"[^>]*>|<(h2|h3)(\s[^>]*)?>([\s\S]*?)<\/\2>/gi,
        (match, openedSection, tag, attrs = "", inner) => {
            if (openedSection) {
                sectionId = openedSection;
                sectionHasHeading = false;
                return match;
            }
            const text = inner.replace(/<[^>]+>/g, "").trim();
            let id = attrs.match(/\bid="([^"]+)"/)?.[1];
            // A section's first heading links to the section itself.
            if (!id && sectionId && !sectionHasHeading) id = sectionId;
            if (!id) {
                id = uniqueSlug(text, ids);
                match = `<${tag} id="${id}"${attrs}>${inner}</${tag}>`;
            }
            sectionHasHeading = true;
            entries.push({ level: tag.toLowerCase() === "h2" ? 1 : 3, id, text });
            return match;
        }
    );
    if (!entries.length) fail(`No headings found for the sidebar in the ${where}.`);
    const list = (prefix) => entries.map((e) => `<li class="${prefix}-l${e.level}"><a href="#${e.id}">${e.text}</a></li>`).join("");

    main = main.replace(
        /<p>(?:\s*(?:·\s*)?<a href="#[^"]+">[^<]*<\/a>)+\s*<\/p>/,
        () => `<h3 id="${uniqueSlug("Contents", ids)}">Contents</h3><ul class="toc-inline">${list("toc")}</ul>`
    );

    const sidebar =
        `<div class="sidebar-toc"><div class="sidebar-inner"><div class="sidebar-title">On this page</div><ul>${list("side")}</ul>` +
        `<div class="sidebar-companion"><div class="sidebar-title">Companion report</div><a href="../">${JOURNEY_TITLE} →</a></div></div></div>`;
    html = html.slice(0, start) + `<div class="layout">${sidebar}<main class="container">${main}</main></div>` + html.slice(end + "</main>".length);
    return insertOnce(html, "</body>", `<script>${read(SIDEBAR_JS)}</script></body>`, `${where} <body>`);
}

function uniqueSlug(text, ids) {
    const base =
        text.toLowerCase().normalize("NFKD").replace(/&[a-z]+;/g, "").replace(/[^\w\s-]/g, "").trim().replace(/[\s_-]+/g, "-") || "section";
    let id = base;
    for (let n = 2; ids.has(id); n++) id = `${base}-${n}`;
    ids.add(id);
    return id;
}

// Applied to every page: embed local images, drop links to files that are not
// published, and add the anchor fix.
function prepareHtml(html, file, removed) {
    const dir = path.dirname(file);

    html = html.replace(/(<img\b[^>]*?\bsrc=")([^"]+)(")/gi, (match, before, src, after) => {
        const type = IMAGE_TYPES[path.extname(src).toLowerCase()];
        const imagePath = path.resolve(dir, src);
        if (isExternal(src) || !type || !fs.existsSync(imagePath)) return match;
        return `${before}data:${type};base64,${fs.readFileSync(imagePath).toString("base64")}${after}`;
    });

    html = html.replace(/\s*·\s*(<a\b[^>]*?\bhref="([^"]*)"[^>]*>[\s\S]*?<\/a>)|(<a\b[^>]*?\bhref="([^"]*)"[^>]*>[\s\S]*?<\/a>)(\s*·\s*)?/gi,
        (match, linkA, hrefA, linkB, hrefB) => {
            const href = hrefA ?? hrefB;
            if (!isUnpublishedFile(href)) return match;
            removed.push(href);
            return "";
        });
    // Separators and paragraphs or list items left empty by the removals.
    html = html.replace(/\s*·\s*(?=<\/(p|li)>)/gi, "");
    html = html.replace(/<(p|li)(\s[^>]*)?>\s*<\/\1>/gi, "");

    const navigation = `<script>${read(NAVIGATION_JS)}</script>`;
    const bodyEnd = html.lastIndexOf("</body>");
    return bodyEnd === -1 ? html + navigation : html.slice(0, bodyEnd) + navigation + html.slice(bodyEnd);
}

function isExternal(href) {
    return /^([a-z][a-z0-9+.-]*:|\/\/|#)/i.test(href);
}

// The file part of a relative link, or null for external links, in-page anchors
// and anything that isn't a plain path (e.g. href="' + url + '" inside a script).
function localPath(href) {
    if (!href || isExternal(href)) return null;
    const target = href.split(/[?#]/)[0];
    return /^[\w%.~\/-]+$/.test(target) ? target : null;
}

// A relative link to a file that is not an HTML page (e.g. .json, .txt, .zip).
function isUnpublishedFile(href) {
    const target = localPath(href);
    return !!target && /\.[a-z0-9]{1,5}$/i.test(target) && !/\.html?$/i.test(target);
}

// Every relative link in build/ must point at a page that exists in build/.
function checkLocalLinks() {
    const broken = [];
    for (const file of walk(BUILD)) {
        const html = read(file);
        for (const [, href] of html.matchAll(/\b(?:href|src)="([^"]*)"/gi)) {
            const target = localPath(href);
            if (!target) continue;
            let resolved = path.resolve(path.dirname(file), decodeURI(target));
            if (target.endsWith("/")) resolved = path.join(resolved, "index.html");
            if (!fs.existsSync(resolved)) broken.push(`${rel(file)} → ${href}`);
        }
    }
    if (broken.length) {
        fail(`Broken links in the staged site:\n  ${[...new Set(broken)].slice(0, 20).join("\n  ")}`);
    }
}

// ---------------------------------------------------------------------------
// Encryption

async function encrypt() {
    const ignored = ["src/", "build/"].every((dir) => spawnSync("git", ["check-ignore", "-q", dir], { cwd: ROOT }).status === 0);
    if (!ignored) fail("src/ and build/ must be listed in .gitignore before building.");
    if (!fs.existsSync(STATICRYPT)) fail("staticrypt is not installed. Run: npm install");

    const liveIndex = path.join(ROOT, "index.html");
    const saltMatch = fs.existsSync(liveIndex) && read(liveIndex).match(/"staticryptSaltUniqueVariableName":\s*"([0-9a-f]{32})"/);
    if (!saltMatch) fail("Could not read the salt from the current index.html. Is it the encrypted live page?");
    const salt = saltMatch[1];

    const password =
        process.env.STATICRYPT_PASSWORD ||
        (process.argv.includes("--show-password") ? await askVisible("Report password: ") : await askHidden("Report password: "));
    if (!password) fail("No password entered.");
    const env = { ...process.env, STATICRYPT_PASSWORD: password };

    // Check the password (and salt) against the live journey report before
    // encrypting anything, so a typo can't lock everyone out.
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "journey-report-"));
    try {
        execFileSync(STATICRYPT, ["index.html", "--decrypt", "-s", salt, "-c", "false", "-d", path.join(tmp, "live")], { cwd: ROOT, env, stdio: "pipe" });
        const decryptedPath = path.join(tmp, "live", "index.html");
        if (!fs.existsSync(decryptedPath)) fail("That password does not unlock the live report. Nothing was changed.");
        console.log("Password matches the live report.");

        const live = read(decryptedPath);
        if (live !== read(path.join(BUILD, "index.html")) && live !== read(JOURNEY_SRC)) {
            console.log(
                "\nNote: the live journey report differs from src/journey-report.html.\n" +
                "That's expected if you're publishing an updated journey report; otherwise check src/ has the latest version."
            );
            if (!(await askYesNo("Publish src/journey-report.html anyway? [y/N] "))) fail("Stopped. Nothing was changed.");
        }

        const out = path.join(tmp, "encrypted");
        execFileSync(
            STATICRYPT,
            [
                "build", "-r", "-d", out,
                "-s", salt, "-c", "false", "--short",
                "-t", TEMPLATE,
                "--template-title", TEMPLATE_TITLE,
                "--template-color-primary", TEMPLATE_COLOR_PRIMARY,
                "--template-color-secondary", TEMPLATE_COLOR_SECONDARY,
            ],
            { cwd: ROOT, env, stdio: "pipe" }
        );
        const encryptedRoot = path.join(out, "build");

        const encryptedFiles = walk(encryptedRoot);
        const notEncrypted = encryptedFiles.filter((f) => !/\.html?$/i.test(f) || !read(f).includes(ENCRYPTED_MARKER) || !read(f).includes(salt));
        if (encryptedFiles.length !== walk(BUILD).length || notEncrypted.length) {
            fail(`Encryption check failed; nothing was changed.\n  ${notEncrypted.map((f) => path.relative(encryptedRoot, f)).join("\n  ")}`);
        }

        fs.copyFileSync(path.join(encryptedRoot, "index.html"), liveIndex);
        fs.rmSync(path.join(ROOT, TIKTOK_DIR), { recursive: true, force: true });
        fs.cpSync(path.join(encryptedRoot, TIKTOK_DIR), path.join(ROOT, TIKTOK_DIR), { recursive: true });
        console.log(`Encrypted ${encryptedFiles.length} pages into index.html and ${TIKTOK_DIR}/.`);
    } finally {
        fs.rmSync(tmp, { recursive: true, force: true });
        fs.rmSync(BUILD, { recursive: true, force: true });
    }

    console.log("\nReady to publish. Check the changes, then push to deploy:\n");
    console.log(execFileSync("git", ["status", "--short"], { cwd: ROOT, encoding: "utf8" }));
    console.log('  git add -A\n  git commit -m "chore: update reports"\n  git push\n');
}

// ---------------------------------------------------------------------------
// Helpers

function read(file) {
    return fs.readFileSync(file, "utf8");
}

function write(file, content) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
}

function walk(dir) {
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        if (entry.name === ".DS_Store") return [];
        const full = path.join(dir, entry.name);
        return entry.isDirectory() ? walk(full) : [full];
    });
}

function rel(file) {
    return path.relative(ROOT, file);
}

function insertOnce(html, find, replacement, where) {
    const found = typeof find === "string" ? html.includes(find) : find.test(html);
    if (!found) fail(`Couldn't find the ${where} to add the companion link or sidebar. Has the report's layout changed?`);
    // A string search inserts the replacement literally; a regex can use $1.
    return typeof find === "string" ? html.replace(find, () => replacement) : html.replace(find, replacement);
}

function fail(message) {
    console.error(`\nERROR: ${message}`);
    process.exit(1);
}

function askHidden(question) {
    if (!process.stdin.isTTY) fail("Run this in a terminal, or set STATICRYPT_PASSWORD.");
    return new Promise((resolve) => {
        const stdin = process.stdin;
        let value = "";
        process.stdout.write(question);
        stdin.setRawMode(true);
        stdin.setEncoding("utf8");
        stdin.resume();
        const onData = (chunk) => {
            // Some terminals wrap pasted text in bracketed-paste markers.
            chunk = chunk.replace(/\u001b\[20[01]~/g, "");
            for (const ch of chunk) {
                if (ch === "\r" || ch === "\n") {
                    stdin.setRawMode(false);
                    stdin.pause();
                    stdin.off("data", onData);
                    process.stdout.write("\n");
                    return resolve(value);
                }
                if (ch === "\u0003") {
                    process.stdout.write("\n");
                    process.exit(130);
                }
                if (ch === "\u007f" || ch === "\b") value = value.slice(0, -1);
                else value += ch;
            }
        };
        stdin.on("data", onData);
    });
}

// npm run build -- --show-password: shows the password while it's typed, then
// clears that line from the screen.
async function askVisible(question) {
    const answer = await askLine(question);
    process.stdout.write(`\u001b[1A\u001b[2K${question}(hidden)\n`);
    return answer;
}

async function askYesNo(question) {
    return /^\s*y(es)?\s*$/i.test(await askLine(question));
}

function askLine(question) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    return new Promise((resolve) =>
        rl.question(question, (answer) => {
            rl.close();
            resolve(answer);
        })
    );
}

// ---------------------------------------------------------------------------

stage();
if (!process.argv.includes("--stage-only")) await encrypt();
