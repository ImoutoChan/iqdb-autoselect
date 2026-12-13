// ==UserScript==
// @name         Favorite F HotKey
// @version      1.3
// @author       ImoutoChan
// @description  Press F to add the current Yande.re post to your favorites.
// @updateURL    https://raw.githubusercontent.com/ImoutoChan/iqdb-autoselect/master/yandere-favorite-hotkey.user.js
// @downloadURL  https://raw.githubusercontent.com/ImoutoChan/iqdb-autoselect/master/yandere-favorite-hotkey.user.js
// @match        https://yande.re/post/show/*
// @grant        none
// ==/UserScript==

(function() {
    'use strict';

    document.addEventListener("keydown", function(e) {
        if (String.fromCharCode(e.which) === 'f' || String.fromCharCode(e.which) === 'F') {
            document.querySelector("#add-to-favs > a").click();
        }
    });
})();
