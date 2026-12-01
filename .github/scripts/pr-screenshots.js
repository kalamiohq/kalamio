#!/usr/bin/env node
// Screenshot check for pull requests, run by .github/workflows/pr-screenshots.yml.
//
// A PR that changes UI files (components, pages and styles under frontend/) has to show the
// change in its description: a before and an after screenshot, or one short video or GIF. A PR
// that touches UI files without changing how anything looks passes when the author ticks the
// template's "No visible change" box. It can't tell whether the images match the change; that's
// still the reviewer's call.
//
// It never checks out or runs PR code. Env: PR_BODY (the description) and CHANGED_FILES (a file
// listing the PR's changed paths, one per line). Exits 1 when screenshots are missing.

const fs = require("fs");

// Files that can change how a page looks. Tests can't, so they don't count.
const UI_FILE = /^frontend\/(src\/.+\.(jsx|tsx|css)|index\.html|public\/.+\.(svg|png|jpe?g|webp|gif|ico)|tailwind\.config\.(js|cjs|mjs|ts))$/;
const TEST_FILE = /(\.test\.[jt]sx?$|\/__tests__\/)/;

const isUiFile = (path) => UI_FILE.test(path) && !TEST_FILE.test(path);

// Template hints and anything else inside <!-- --> are invisible, so they never count.
const stripComments = (body) => body.replace(/<!--[\s\S]*?(-->|$)/g, "");

const VIDEO_URL = /\.(mp4|mov|webm)(\?|#|$)/i;
const GIF_URL = /\.gif(\?|#|$)/i;

// Counts what the description shows: images (markdown or <img>) and videos. GitHub pastes an
// uploaded image as ![..](url) or <img src="url">, and an uploaded video as its bare
// https://github.com/user-attachments/assets/<id> link, so a bare attachment link is a video.
const countMedia = (rawBody) => {
    let body = stripComments(rawBody || "");
    const urls = [];
    body = body.replace(/!\[[^\]]*\]\(\s*<?([^)\s>]+)>?[^)]*\)/g, (_, url) => { urls.push(url); return " "; });
    body = body.replace(/<img\b[^>]*?\bsrc\s*=\s*["']?([^"'\s>]+)[^>]*>/gi, (_, url) => { urls.push(url); return " "; });

    let images = 0;
    let videos = 0;
    for (const url of urls) {
        if (VIDEO_URL.test(url)) videos += 1;
        else if (GIF_URL.test(url)) videos += 1; // a GIF is a recording: it can show before and after
        else images += 1;
    }
    videos += (body.match(/<video\b/gi) || []).length;
    for (const url of body.match(/https?:\/\/\S+/g) || []) {
        if (VIDEO_URL.test(url) || /^https:\/\/github\.com\/user-attachments\/assets\/[\w-]+\/?$/.test(url)) videos += 1;
    }
    return { images, videos };
};

const markedNoVisibleChange = (rawBody) =>
    /^\s*[-*]\s*\[[xX]\]\s*\**No visible change/m.test(stripComments(rawBody || ""));

// Returns { ok, message, uiFiles }.
const check = (body, changedFiles) => {
    const uiFiles = changedFiles.filter(isUiFile);
    if (uiFiles.length === 0) return { ok: true, uiFiles, message: "No UI files changed, so no screenshots are needed." };
    if (markedNoVisibleChange(body)) return { ok: true, uiFiles, message: "UI files changed, and the description says nothing looks different." };

    const { images, videos } = countMedia(body);
    if (images >= 2 || videos >= 1) {
        return { ok: true, uiFiles, message: `UI files changed, and the description shows it (${images} image(s), ${videos} video(s) or GIF(s)).` };
    }
    const found = images === 1 ? "only one screenshot" : "no screenshots";
    return {
        ok: false,
        uiFiles,
        message:
            `This PR changes UI files but its description has ${found}. Under "Screenshots", add a ` +
            "screenshot of the same screen before and after the change, or one short video that shows both. " +
            'If nothing looks different, tick "No visible change" instead. Editing the description runs this check again.',
    };
};

module.exports = { isUiFile, countMedia, markedNoVisibleChange, check };

if (require.main === module) {
    const changed = fs.readFileSync(process.env.CHANGED_FILES, "utf8").split("\n").map((l) => l.trim()).filter(Boolean);
    const result = check(process.env.PR_BODY || "", changed);
    const list = result.uiFiles.slice(0, 15).map((f) => `- \`${f}\``).join("\n");
    const more = result.uiFiles.length > 15 ? `\n- …and ${result.uiFiles.length - 15} more` : "";

    console.log(result.message);
    if (result.uiFiles.length) console.log(`UI files changed:\n${list}${more}`);
    if (process.env.GITHUB_STEP_SUMMARY) {
        const summary = `### ${result.ok ? "Screenshots: OK" : "Screenshots needed"}\n\n${result.message}\n` +
            (result.uiFiles.length ? `\nUI files changed:\n\n${list}${more}\n` : "");
        fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
    }
    if (!result.ok) {
        console.log(`::error title=Screenshots needed::${result.message}`);
        process.exit(1);
    }
}
