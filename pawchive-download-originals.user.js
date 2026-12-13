// ==UserScript==
// @name         Pawchive — Download Originals
// @namespace    urn:pawchive-download-originals
// @version      1.1.2
// @author       ImoutoChan
// @description  Download original Pawchive files individually, together or by extension.
// @updateURL    https://raw.githubusercontent.com/ImoutoChan/iqdb-autoselect/master/pawchive-download-originals.user.js
// @downloadURL  https://raw.githubusercontent.com/ImoutoChan/iqdb-autoselect/master/pawchive-download-originals.user.js
// @match        https://pawchive.pw/*
// @run-at       document-idle
// @noframes
// @grant        GM_xmlhttpRequest
// @connect      self
// @connect      file.pawchive.pw
// @connect      img.pawchive.pw
// @connect      t1.pawchive.pw
// @connect      n1.pawchive.pw
// @connect      n2.pawchive.pw
// @connect      n3.pawchive.pw
// @connect      n4.pawchive.pw
// ==/UserScript==

(() => {
    'use strict';

    const FILE_HOSTS = new Set([
        'pawchive.pw', 'file.pawchive.pw', 'img.pawchive.pw', 't1.pawchive.pw',
        'n1.pawchive.pw', 'n2.pawchive.pw', 'n3.pawchive.pw', 'n4.pawchive.pw'
    ]);
    const POST_PATH = /^\/(?:[^/]+\/)?user\/[^/]+\/post\/[^/]+\/?$/;
    const ORIGINAL_PATH = /^\/(?:data|f)\/[^/]/;
    const BUTTON_ID = 'pawchive-download-originals';
    const CONTENT = '.post__body, .post__content, .post__files, .post__attachments, .post__attachment, .post__downloads';

    function originalUrl(value, pageUrl, fromThumbnail = false) {
        if (!value) return null;

        let url;
        try {
            url = new URL(value, pageUrl);
        } catch {
            return null;
        }
        if (url.protocol !== 'https:' || !FILE_HOSTS.has(url.hostname) || url.port || url.username || url.password) {
            return null;
        }

        const thumbnail = url.pathname.match(/^\/thumbnail(\/data\/[^/].*)$/);
        if (thumbnail && fromThumbnail) {
            // Some images expose only the classic thumbnail path in the post markup.
            return new URL(`${thumbnail[1]}${url.search}`, 'https://file.pawchive.pw');
        }

        url.hash = '';
        return ORIGINAL_PATH.test(url.pathname) ? url : null;
    }

    function decodeName(value) {
        try {
            return decodeURIComponent(value);
        } catch {
            return value;
        }
    }

    function safeName(value) {
        const basename = String(value || '').split(/[/\\]/).pop();
        const name = basename.replace(/[<>:"|?*\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g, '_')
            .replace(/[ .]+$/, '');
        return /^(?:CON|PRN|AUX|NUL|COM[1-9¹²³]|LPT[1-9¹²³])(?:\.|$)/i.test(name) ? `_${name}` : name;
    }

    function nameFromUrl(url) {
        return safeName(decodeName(url.pathname.split('/').pop()));
    }

    function fileExtension(file) {
        const name = file.name || nameFromUrl(file.url);
        return name.match(/^.+\.([a-z0-9][a-z0-9+_-]*)$/i)?.[1].toUpperCase() || '';
    }

    function collectFiles(post, pageUrl) {
        const files = new Map();
        // Include both direct attachment links and the sources of inline media.
        for (const element of post.querySelectorAll('a[href], img, video, audio, source')) {
            if (!element.closest(CONTENT) && !element.closest('.fileThumb, .post__attachment-link')) continue;

            const link = element.closest('a[href]');
            const fromLink = originalUrl(link?.getAttribute('href'), pageUrl);
            const url = fromLink || (element.matches('a') ? null : (
                originalUrl(element.getAttribute('data-src'), pageUrl, element.matches('img')) ||
                originalUrl(element.getAttribute('src'), pageUrl, element.matches('img'))
            ));
            if (!url) continue;

            const label = link?.matches('.post__attachment-link') ? link.textContent.trim().replace(/^download\s+/i, '') : '';
            const name = safeName(url.searchParams.get('f')) || safeName(fromLink && link.getAttribute('download')) ||
                (/\.[\w-]{1,12}$/.test(label) ? safeName(label) : '');
            const key = url.pathname.startsWith('/data/') ? url.pathname : url.origin + url.pathname;
            const existing = files.get(key);
            if (!existing || (!existing.name && name)) files.set(key, { url, name });
        }
        return [...files];
    }

    function responseFilename(disposition) {
        const extended = disposition.match(/(?:^|;)\s*filename\*=utf-8'[^']*'([^;\s]+)/i);
        if (extended) return safeName(decodeName(extended[1]));

        const plain = disposition.match(/(?:^|;)\s*filename\s*=\s*(?:"([^"]*)"|([^;]*))/i);
        return safeName(plain?.[1] ?? plain?.[2]);
    }

    function requestFile(url) {
        return new Promise((resolve, reject) => {
            const rejectHttp = status => reject(new Error(status ? `HTTP ${status}` : 'Network error or host access denied'));
            GM_xmlhttpRequest({
                method: 'GET',
                url: url.href,
                responseType: 'blob',
                anonymous: true,
                redirect: 'error',
                timeout: 300_000,
                onload(response) {
                    if (response.status !== 200) {
                        rejectHttp(response.status);
                        return;
                    }
                    if (response.finalUrl && !originalUrl(response.finalUrl)) {
                        reject(new Error('Invalid final file URL'));
                        return;
                    }
                    if (!response.response) {
                        reject(new Error('The server returned an empty response'));
                        return;
                    }
                    const disposition = (response.responseHeaders || '').match(/^content-disposition:\s*([^\r\n]*)/im)?.[1] || '';
                    resolve({ blob: response.response, disposition });
                },
                onerror: response => rejectHttp(response?.status),
                ontimeout: () => reject(new Error('Request timed out')),
                onabort: () => reject(new Error('Download aborted'))
            });
        });
    }

    async function downloadFile({ url, name }) {
        const { blob, disposition } = await requestFile(url);
        const filename = name || responseFilename(disposition) || nameFromUrl(url);
        const isHtml = /^(?:text\/html|application\/xhtml\+xml)\b/i.test(blob.type);
        if (!filename || (isHtml && !/^\s*attachment\b/i.test(disposition))) {
            throw new Error('The server did not return a file');
        }

        const link = document.createElement('a');
        const objectUrl = URL.createObjectURL(blob);
        link.href = objectUrl;
        link.download = filename;
        try {
            link.click();
        } finally {
            // Give the browser time to start reading the object URL.
            setTimeout(() => URL.revokeObjectURL(objectUrl), 10_000);
        }
    }

    async function downloadFiles(button, selection, suffix, previousFailures) {
        const files = selection.filter(([key]) => !previousFailures || previousFailures.has(key));
        if (files.length === 0) {
            button.textContent = selection.length ? `Download${suffix}` : 'No originals found';
            button.title = '';
            return null;
        }

        const failed = new Map();
        for (const [index, [key, file]] of files.entries()) {
            button.textContent = `Downloading${suffix} ${index + 1} of ${files.length}…`;
            try {
                await downloadFile(file);
            } catch (error) {
                const name = file.name || nameFromUrl(file.url);
                // Extension errors may contain the full URL, including a temporary signature.
                const reason = String(error?.message || 'Download failed').replace(/https?:\/\/\S+/gi, '[URL hidden]');
                const detail = `${name} (${file.url.hostname}) — ${reason}`;
                failed.set(key, detail);
                console.warn('[Pawchive Download Originals]', detail);
            }
        }
        button.textContent = failed.size ? `Retry${suffix} (${failed.size})` : `Download${suffix}`;
        button.title = [...failed.values()].slice(0, 5).join('\n');
        return failed.size ? failed : null;
    }

    function mountButtons(header, pagePath) {
        const post = header.closest('article, .post') || header.closest('main') || document;
        const row = document.createElement('div');
        row.setAttribute('role', 'group');
        row.setAttribute('aria-label', 'Download post files');
        row.style.cssText = 'display: flex; flex-wrap: wrap; align-items: center; align-self: start; gap: .35rem; max-width: 100%; margin-top: .4em;';
        const buttons = new Map();
        let busy = false;

        function addButton(extension) {
            const button = document.createElement('button');
            const suffix = extension ? ` ${extension}` : '';
            let failures = null;
            button.type = 'button';
            if (!extension) button.id = BUTTON_ID;
            button.textContent = `Download${suffix}`;
            button.style.cssText = [
                'display: inline-flex', 'align-items: center', 'flex: 0 0 auto', 'width: max-content', 'max-width: 100%',
                'height: auto', 'min-height: 0', 'font: inherit', 'font-size: .875rem', 'line-height: 1.25', 'color: inherit',
                'padding: .35em .8em', 'border: 1px solid currentColor', 'border-radius: .35em',
                'background: transparent', 'cursor: pointer'
            ].join(';');
            button.addEventListener('click', async event => {
                if (!event.isTrusted || busy || location.pathname !== pagePath) return;

                const files = collectFiles(post, location.href);
                const selection = extension ? files.filter(([, file]) => fileExtension(file) === extension) : files;
                busy = true;
                for (const control of buttons.values()) control.disabled = true;
                try {
                    failures = await downloadFiles(button, selection, suffix, failures);
                } finally {
                    busy = false;
                    for (const control of buttons.values()) control.disabled = false;
                    refreshGroups();
                }
            });
            buttons.set(extension, button);
            row.append(button);
        }

        function refreshGroups() {
            if (busy) return;
            const extensions = new Set(collectFiles(post, location.href).map(([, file]) => fileExtension(file)));
            extensions.delete('');
            for (const [extension, button] of buttons) {
                if (extension && !extensions.has(extension)) {
                    button.remove();
                    buttons.delete(extension);
                }
            }
            for (const extension of extensions) {
                if (!buttons.has(extension)) addButton(extension);
            }
        }

        addButton('');
        if (header.matches('.post__header')) (header.querySelector('.post__info') || header).append(row);
        else header.after(row);
        return { row, header, pagePath, refreshGroups };
    }

    let toolbar;
    let refreshFrame;

    function refreshButtons() {
        refreshFrame = undefined;
        const pagePath = location.pathname;
        const header = POST_PATH.test(pagePath) && (document.querySelector('.post__header') || document.querySelector('.post__title'));
        if (!header || toolbar?.header !== header || toolbar.pagePath !== pagePath || !toolbar.row.isConnected) {
            toolbar?.row.remove();
            toolbar = header ? mountButtons(header, pagePath) : undefined;
        }
        toolbar?.refreshGroups();
    }

    function scheduleRefresh() {
        refreshFrame ??= requestAnimationFrame(refreshButtons);
    }

    refreshButtons();
    new MutationObserver(scheduleRefresh).observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['href', 'src', 'data-src', 'download']
    });
    window.addEventListener('popstate', scheduleRefresh);
})();
