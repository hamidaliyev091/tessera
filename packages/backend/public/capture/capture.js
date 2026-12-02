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
  var errorEl = document.getElementById('action-error');
  var refreshBtn = document.getElementById('refresh-btn');
  var injectBtn = document.getElementById('inject-btn');
  var clearBtn = document.getElementById('clear-btn');

  function setError(message) {
    if (!errorEl) return;
    if (!message) {
      errorEl.textContent = '';
      errorEl.className = 'action-error hidden';
      return;
    }
    errorEl.textContent = message;
    errorEl.className = 'action-error';
  }

  function setButtonBusy(btn, busy, busyLabel, idleLabel) {
    if (!btn) return;
    btn.disabled = busy;
    btn.textContent = busy ? busyLabel : idleLabel;
  }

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

  function copyTextWithFallback(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      return navigator.clipboard.writeText(text).catch(function () {
        return legacyCopy(text);
      });
    }
    return legacyCopy(text);
  }

  function legacyCopy(text) {
    return new Promise(function (resolve, reject) {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.className = 'sr-copy-helper';
      document.body.appendChild(ta);
      ta.select();
      try {
        var ok = document.execCommand('copy');
        document.body.removeChild(ta);
        if (ok) {
          resolve();
        } else {
          reject(new Error('Clipboard copy failed'));
        }
      } catch (err) {
        document.body.removeChild(ta);
        reject(err);
      }
    });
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

    var cookieHeader = element('div', 'cookie-header');
    cookieHeader.appendChild(element('h2', 'capture-title', 'Captured session cookie'));

    var cookieText = event.cookie || '';
    var copyBtn = element('button', 'btn copy-btn', 'Copy Cookie');
    copyBtn.type = 'button';
    if (!cookieText) {
      copyBtn.disabled = true;
      copyBtn.title = 'No cookie string captured on this callback';
    } else {
      copyBtn.addEventListener('click', function () {
        copyTextWithFallback(cookieText)
          .then(function () {
            copyBtn.textContent = 'Copied';
            copyBtn.className = 'btn copy-btn copy-btn-done';
            window.setTimeout(function () {
              copyBtn.textContent = 'Copy Cookie';
              copyBtn.className = 'btn copy-btn';
            }, 1500);
          })
          .catch(function () {
            setError('Unable to copy cookie to clipboard in this browser context.');
          });
      });
    }
    cookieHeader.appendChild(copyBtn);
    card.appendChild(cookieHeader);

    var cookieBlock = element('pre', 'cookie-block');
    cookieBlock.appendChild(document.createTextNode(cookieText || '(empty cookie string)'));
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

  var lastRenderSignature = null;

  function render(events) {
    var cookieCount = 0;
    var sigParts = [];
    for (var i = 0; i < events.length; i += 1) {
      var ev = events[i];
      if (ev && ev.cookie) {
        cookieCount += 1;
      }
      sigParts.push((ev && ev.id ? ev.id : i) + ':' + (ev && ev.ts ? ev.ts : ''));
    }

    countEl.textContent = String(events.length);
    cookieCountEl.textContent = String(cookieCount);
    feedStateEl.textContent = events.length > 0 ? 'FEEDING' : 'EMPTY';
    feedStateEl.className = events.length > 0 ? 'state-hot' : 'state-empty';
    lastCaptureEl.textContent = events.length > 0 ? new Date(events[0].ts).toLocaleTimeString() : '—';

    var signature = sigParts.join('|');
    if (signature === lastRenderSignature) {
      return;
    }
    lastRenderSignature = signature;

    feed.textContent = '';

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
        setError('');
      })
      .catch(function (err) {
        statusPill.textContent = 'FEED OFFLINE';
        statusPill.className = 'pill pill-offline';
        setError(err && err.message ? err.message : 'Unable to reach capture feed API');
      });
  }

  refreshBtn.addEventListener('click', function () {
    setButtonBusy(refreshBtn, true, 'Refreshing…', 'Refresh');
    refresh().finally(function () {
      setButtonBusy(refreshBtn, false, 'Refreshing…', 'Refresh');
    });
  });

  injectBtn.addEventListener('click', function () {
    setButtonBusy(injectBtn, true, 'Injecting…', 'Inject test callback');
    fetch(INJECT_URL, { credentials: 'include', cache: 'no-store' })
      .then(function (response) {
        if (!response.ok) {
          throw new Error('Self-test callback returned HTTP ' + response.status);
        }
        return refresh();
      })
      .catch(function (err) {
        setError(err && err.message ? err.message : 'Failed to inject test callback');
      })
      .finally(function () {
        setButtonBusy(injectBtn, false, 'Injecting…', 'Inject test callback');
      });
  });

  clearBtn.addEventListener('click', function () {
    setButtonBusy(clearBtn, true, 'Clearing…', 'Clear feed');
    fetch('/api/capture/events', { method: 'DELETE', credentials: 'include', cache: 'no-store' })
      .then(function (response) {
        if (!response.ok) {
          throw new Error('Clear feed returned HTTP ' + response.status);
        }
        return refresh();
      })
      .catch(function (err) {
        setError(err && err.message ? err.message : 'Failed to clear capture feed');
      })
      .finally(function () {
        setButtonBusy(clearBtn, false, 'Clearing…', 'Clear feed');
      });
  });

  void refresh();
  window.setInterval(function () {
    if (!document.hidden) {
      void refresh();
    }
  }, POLL_INTERVAL_MS);
})();
