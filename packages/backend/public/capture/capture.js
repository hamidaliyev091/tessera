/*
 * Attacker Capture Panel — classroom projector feed for the Module 03 XSS demo.
 * Strict-CSP safe: no inline script, no inline handlers, no innerHTML with data.
 * Every captured value is rendered with document.createTextNode / textContent.
 */
(function () {
  'use strict';

  var POLL_INTERVAL_MS = 1000;
  var EVENTS_URL = '/api/capture/events?limit=50';
  var INJECT_URL =
    '/api/capture/cb?t=panel-selftest&c=' +
    encodeURIComponent('tessera_token=SYNTHETIC_PANEL_TEST_COOKIE') +
    '&u=' +
    encodeURIComponent(window.location.origin + '/capture/') +
    '&n=' +
    encodeURIComponent('Injected from the capture panel self-test button');

  var feed = document.getElementById('feed');
  var countEl = document.getElementById('count');
  var cookieCountEl = document.getElementById('cookie-count');
  var feedStateEl = document.getElementById('feed-state');
  var lastCaptureEl = document.getElementById('last-capture');
  var statusPill = document.getElementById('status-pill');

  function element(tag, className, text) {
    var node = document.createElement(tag);
    if (className) {
      node.className = className;
    }
    if (text !== undefined && text !== null) {
      node.appendChild(document.createTextNode(String(text)));
    }
    return node;
  }

  function metaRow(label, value) {
    var row = element('div', 'meta-row');
    row.appendChild(element('span', 'meta-label', label));
    row.appendChild(element('span', 'meta-value', value || '—'));
    return row;
  }

  function renderEmpty() {
    var wrap = element('div', 'empty-state');
    wrap.appendChild(element('h2', null, 'Waiting for captured callbacks…'));
    wrap.appendChild(
      element(
        'p',
        null,
        'Plant the demonstration review in the storefront, then open that product as the victim. ' +
          'The exfiltrated tessera_token cookie will appear here in large print.'
      )
    );
    wrap.appendChild(
      element(
        'p',
        'empty-hint',
        'After the Blue Team applies patch 03, reload the product page — this panel must stay empty.'
      )
    );
    return wrap;
  }

  function renderCard(event) {
    var card = element('article', 'capture-card');

    var head = element('div', 'capture-head');
    head.appendChild(element('span', 'capture-kind', (event.kind || 'xss').toUpperCase()));
    head.appendChild(element('time', 'capture-time', new Date(event.ts).toLocaleTimeString()));
    head.appendChild(element('span', 'capture-ip', 'Source: ' + (event.remoteIp || 'unknown')));
    card.appendChild(head);

    card.appendChild(element('h2', 'capture-title', 'Captured session cookie'));
    var cookieBlock = element('pre', 'cookie-block');
    cookieBlock.appendChild(document.createTextNode(event.cookie || '(empty cookie string)'));
    card.appendChild(cookieBlock);

    var meta = element('div', 'capture-meta');
    meta.appendChild(metaRow('Page URL', event.pageUrl));
    meta.appendChild(metaRow('Referer', event.referer));
    meta.appendChild(metaRow('User agent', event.userAgent));
    if (event.note) {
      meta.appendChild(metaRow('Note', event.note));
    }
    card.appendChild(meta);

    return card;
  }

  function render(events) {
    feed.textContent = '';

    var cookieCount = 0;
    for (var i = 0; i < events.length; i += 1) {
      if (events[i] && events[i].cookie) {
        cookieCount += 1;
      }
    }

    countEl.textContent = String(events.length);
    cookieCountEl.textContent = String(cookieCount);
    feedStateEl.textContent = events.length > 0 ? 'FEEDING' : 'EMPTY';
    feedStateEl.className = events.length > 0 ? 'state-hot' : 'state-empty';
    lastCaptureEl.textContent = events.length > 0 ? new Date(events[0].ts).toLocaleTimeString() : '—';

    if (events.length === 0) {
      feed.appendChild(renderEmpty());
      return;
    }

    for (var j = 0; j < events.length; j += 1) {
      feed.appendChild(renderCard(events[j]));
    }
  }

  function refresh() {
    return fetch(EVENTS_URL, { credentials: 'include', cache: 'no-store' })
      .then(function (response) {
        if (!response.ok) {
          throw new Error('Capture feed returned HTTP ' + response.status);
        }
        return response.json();
      })
      .then(function (payload) {
        render(Array.isArray(payload.events) ? payload.events : []);
        statusPill.textContent = 'LIVE';
        statusPill.className = 'pill pill-live';
      })
      .catch(function () {
        statusPill.textContent = 'FEED OFFLINE';
        statusPill.className = 'pill pill-offline';
      });
  }

  document.getElementById('refresh-btn').addEventListener('click', function () {
    void refresh();
  });

  document.getElementById('inject-btn').addEventListener('click', function () {
    fetch(INJECT_URL, { credentials: 'include', cache: 'no-store' }).then(function () {
      window.setTimeout(refresh, 150);
    });
  });

  document.getElementById('clear-btn').addEventListener('click', function () {
    fetch('/api/capture/events', { method: 'DELETE', credentials: 'include' }).then(function () {
      void refresh();
    });
  });

  void refresh();
  window.setInterval(function () {
    if (!document.hidden) {
      void refresh();
    }
  }, POLL_INTERVAL_MS);
})();
