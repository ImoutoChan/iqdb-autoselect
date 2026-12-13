// ==UserScript==
// @name         Rule34 md5 над тегами
// @namespace    imouto-rebirth
// @version      1.1
// @updateURL    https://raw.githubusercontent.com/ImoutoChan/iqdb-autoselect/master/rule34-md5.user.js
// @downloadURL  https://raw.githubusercontent.com/ImoutoChan/iqdb-autoselect/master/rule34-md5.user.js
// @description  Показывает md5 файла поста rule34.xxx над списком тегов и кнопку «копировать». Без API берёт хеш из имён файлов на странице; при сохранённых ключах сверяет с полем hash из базы rule34 через dapi.
// @match        https://rule34.xxx/*
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_setClipboard
// @grant        GM_xmlhttpRequest
// @connect      api.rule34.xxx
// @run-at       document-idle
// @noframes
// ==/UserScript==

(() => {
    'use strict';

    const DAPI_URL = 'https://api.rule34.xxx/index.php?page=dapi&s=post&q=index&json=1';
    const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
    const PANEL_ID = 'imouto-r34-md5';

    const FILE_NAME_HASH = /\/(?:images|samples)\/\d+\/(?:thumbnail_|sample_)?([0-9a-f]{32})\.(?:mp4|webm|gif|jpe?g|png|webp)(?:[?#/]|$)/i;

    const postId = new URLSearchParams(location.search).get('id');
    if (!postId || !/^\d+$/.test(postId)) {
        return;
    }

    const store = {
        get(key, fallback) {
            return typeof GM_getValue === 'function' ? GM_getValue(key, fallback) : (localStorage.getItem(key) ?? fallback);
        },
        set(key, value) {
            if (typeof GM_setValue === 'function') {
                GM_setValue(key, value);
            } else {
                localStorage.setItem(key, value);
            }
        },
    };

    const readHashFromFileRefs = () => {
        const sources = [
            ...document.querySelectorAll('meta[property="og:image"], meta[name="twitter:image"]'),
            ...document.querySelectorAll('#post-view a[href]'),
            document.getElementById('image'),
            document.getElementById('gelcomVideoPlayer'),
            ...document.querySelectorAll('#post-view source'),
        ].filter(Boolean);

        const counts = new Map();
        for (const node of sources) {
            const value = node.getAttribute('href') || node.getAttribute('src') || node.getAttribute('poster') || node.getAttribute('content') || '';
            const match = FILE_NAME_HASH.exec(value);
            if (!match) {
                continue;
            }

            const isOriginalLink = /^original image$/i.test((node.textContent || '').trim());
            counts.set(match[1], { weight: (counts.get(match[1])?.weight ?? 0) + 1 + (isOriginalLink ? 10 : 0) });
        }

        return [...counts.entries()]
            .sort((a, b) => b[1].weight - a[1].weight)
            .map(([hash]) => hash);
    };

    const copyText = async (text) => {
        try {
            GM_setClipboard(text, 'text');
            return true;
        } catch {
            try {
                await navigator.clipboard.writeText(text);
                return true;
            } catch {
                return false;
            }
        }
    };

    const requestDbHash = (credentials) => new Promise((resolve, reject) => {
        const url = `${DAPI_URL}&id=${postId}&limit=1&user_id=${encodeURIComponent(credentials.userId)}&api_key=${encodeURIComponent(credentials.apiKey)}`;
        GM_xmlhttpRequest({
            method: 'GET',
            url,
            timeout: 20000,
            onload: (response) => {
                if (response.status !== 200) {
                    reject(new Error(`HTTP ${response.status}`));
                    return;
                }

                let payload;
                try {
                    payload = JSON.parse(response.responseText);
                } catch {
                    reject(new Error('не JSON (ключи не приняты?)'));
                    return;
                }

                if (typeof payload === 'string') {
                    reject(new Error(payload.trim()));
                    return;
                }

                const post = Array.isArray(payload) ? payload[0] : payload;
                if (!post) {
                    reject(new Error('пост не найден'));
                    return;
                }

                resolve((post.hash || post.md5 || '').toLowerCase());
            },
            onerror: () => reject(new Error('запрос не прошёл (CORS/сеть)')),
            ontimeout: () => reject(new Error('таймаут')),
        });
    });

    const makeButton = (label, title, onClick) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = label;
        button.title = title;
        button.style.cssText = 'cursor:pointer;font-size:10px;padding:1px 4px;margin:2px 4px 0 0;border:1px solid #888;border-radius:3px;background:#eee;color:#000';
        button.addEventListener('click', onClick);
        return button;
    };

    const renderDbLine = (dbHash, pageHash) => {
        const line = document.createElement('div');
        line.style.cssText = 'font:10px/1.35 monospace;word-break:break-all;margin-top:4px';

        if (!dbHash) {
            return null;
        }

        const matches = dbHash === pageHash;
        line.textContent = `база: ${dbHash} ${matches ? '✓' : '⚠ не совпал'}`;
        line.style.color = matches ? '#2c6e2c' : '#a12626';
        line.style.fontWeight = matches ? 'normal' : 'bold';
        return line;
    };

    const showCredentialsDialog = (onSaved) => {
        const userId = window.prompt('rule34 user_id (7 цифр) — страница account&s=options', store.get('r34md5.userId', ''));
        if (userId === null) {
            return;
        }

        const apiKey = window.prompt('rule34 api_key (128 символов)', store.get('r34md5.apiKey', ''));
        if (!apiKey) {
            return;
        }

        store.set('r34md5.userId', userId.trim());
        store.set('r34md5.apiKey', apiKey.trim());
        onSaved();
    };

    const buildPanel = () => {
        const hashes = readHashFromFileRefs();
        const pageHash = hashes[0] ?? '';

        const panel = document.createElement('div');
        panel.id = PANEL_ID;
        panel.style.cssText = 'margin:0 0 8px;padding:4px 5px;border:1px solid #999;background:#f6f6f6;font-size:11px';

        const title = document.createElement('div');
        title.textContent = 'md5 файла';
        title.style.cssText = 'font-size:10px;opacity:.7';
        panel.appendChild(title);

        const value = document.createElement('div');
        value.style.cssText = 'font:11px/1.35 monospace;word-break:break-all;user-select:all';
        value.textContent = pageHash || 'не найден на странице';
        if (!pageHash) {
            value.style.color = '#a12626';
        }
        panel.appendChild(value);

        const actions = document.createElement('div');
        if (pageHash) {
            const copyButton = makeButton('копировать', 'Скопировать md5 в буфер', async () => {
                copyButton.textContent = (await copyText(pageHash)) ? '✓ скопировано' : 'не вышло';
                window.setTimeout(() => { copyButton.textContent = 'копировать'; }, 1500);
            });
            actions.appendChild(copyButton);
        }

        if (hashes.length > 1) {
            const warning = document.createElement('div');
            warning.style.cssText = 'font-size:10px;color:#a12626;margin-top:3px';
            warning.textContent = `на странице ${hashes.length} разных хешей: ${hashes.join(', ')}`;
            panel.appendChild(warning);
        }

        panel.appendChild(actions);

        const refresh = async (bypassCache) => {
            const userId = store.get('r34md5.userId', '');
            const apiKey = store.get('r34md5.apiKey', '');
            if (!userId || !apiKey) {
                showCredentialsDialog(() => refresh(true));
                return;
            }

            const cacheKey = `r34md5.db.${postId}`;
            const cached = bypassCache ? null : JSON.parse(store.get(cacheKey, 'null'));
            if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
                renderDb(renderDbLine(cached.hash, pageHash));
                return;
            }

            try {
                const dbHash = await requestDbHash({ userId, apiKey });
                store.set(cacheKey, JSON.stringify({ hash: dbHash, at: Date.now() }));
                renderDb(renderDbLine(dbHash, pageHash));
            } catch (error) {
                const line = document.createElement('div');
                line.style.cssText = 'font-size:10px;color:#a12626;margin-top:4px';
                line.textContent = `по API: ${error.message}`;
                renderDb(line);
            }
        };

        const dbSlot = document.createElement('div');
        panel.appendChild(dbSlot);

        const renderDb = (line) => {
            dbSlot.replaceChildren();
            if (line) {
                dbSlot.appendChild(line);
            }
        };

        const hasCredentials = store.get('r34md5.userId', '') && store.get('r34md5.apiKey', '');
        if (typeof GM_xmlhttpRequest === 'function') {
            actions.appendChild(hasCredentials
                ? makeButton('по API', 'Сверить хеш из базы rule34 (поле hash)', () => refresh(false))
                : makeButton('сверить по API', 'Нужны user_id и api_key из account&s=options', () => refresh(false)));
        }

        return panel;
    };

    const insertPanel = (panel) => {
        const tagList = document.getElementById('tag-sidebar');
        const sidebar = tagList?.closest('div') ?? document.querySelector('#sidebar, div.sidebar');
        if (!sidebar) {
            return false;
        }

        if (tagList) {
            sidebar.insertBefore(panel, tagList.previousElementSibling ?? tagList);
        } else {
            sidebar.insertBefore(panel, sidebar.firstChild);
        }

        return true;
    };

    const panel = buildPanel();
    if (!insertPanel(panel)) {
        console.warn('[rule34 md5] не найден блок тегов, панель не вставлена');
    }
})();
