/* ============================================================
   abMotion — site behaviour
   ============================================================ */
(function () {
  'use strict';

  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------------------------------------------------------
     Luma key

     The logo clips are white artwork on solid black and need the black to be
     transparent. CSS cannot do this reliably: mix-blend-mode is ignored on
     <video> in Safari, and filter: url(#svg) is not dependable either. So each
     tagged clip is drawn into a canvas and its brightness is copied into the
     alpha channel. That is plain canvas 2D, which every browser supports.

     Cost is kept down by rendering at a capped resolution (data-lumakey), only
     running while the element is on screen, and holding to ~30fps.
     --------------------------------------------------------- */
  (function lumaKey() {
    var clips = Array.prototype.slice.call(document.querySelectorAll('video[data-lumakey]'));

    clips.forEach(function (video) {
      var cap = parseInt(video.getAttribute('data-lumakey'), 10) || 640;

      /* the canvas takes the video's place, inheriting all of its layout CSS */
      var canvas = document.createElement('canvas');
      canvas.className = video.className;
      canvas.setAttribute('aria-hidden', 'true');
      if (video.hasAttribute('data-d')) {
        canvas.setAttribute('data-d', video.getAttribute('data-d'));
        video.removeAttribute('data-d');
      }
      video.parentNode.insertBefore(canvas, video);
      video.className = 'lumakey-src';

      var ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) { video.className = canvas.className; canvas.remove(); return; }

      var sized = false;
      function size() {
        if (!video.videoWidth) return false;
        var scale = Math.min(1, cap / video.videoWidth);
        canvas.width = Math.max(2, Math.round(video.videoWidth * scale));
        canvas.height = Math.max(2, Math.round(video.videoHeight * scale));
        sized = true;
        return true;
      }

      var onScreen = true;
      if ('IntersectionObserver' in window) {
        onScreen = false;
        new IntersectionObserver(function (entries) {
          onScreen = entries[0].isIntersecting;
          if (onScreen) {
            var pr = video.play();
            if (pr && pr.catch) pr.catch(function () {});
          } else {
            video.pause();
          }
        }, { rootMargin: '200px' }).observe(canvas);
      }

      var last = 0;
      function draw(now) {
        requestAnimationFrame(draw);
        if (!onScreen || now - last < 33) return;
        last = now;
        if (!sized && !size()) return;
        if (video.readyState < 2) return;

        var w = canvas.width, h = canvas.height;
        ctx.drawImage(video, 0, 0, w, h);
        var img = ctx.getImageData(0, 0, w, h);
        var d = img.data;
        for (var i = 0; i < d.length; i += 4) {
          /* brightness becomes alpha; the artwork itself is forced to white */
          d[i + 3] = (d[i] * 0.2126 + d[i + 1] * 0.7152 + d[i + 2] * 0.0722) | 0;
          d[i] = 255; d[i + 1] = 255; d[i + 2] = 255;
        }
        ctx.putImageData(img, 0, 0);
      }

      /* size straight away when metadata is already in (a cached clip fires no
         further events), and cover the cold-load case with listeners */
      size();
      video.addEventListener('loadedmetadata', size);
      video.addEventListener('loadeddata', size);
      requestAnimationFrame(draw);

      var pr = video.play();
      if (pr && pr.catch) pr.catch(function () {});
    });
  })();

  /* ---------------------------------------------------------
     Hero reveal — runs immediately on load
     --------------------------------------------------------- */
  function startHero() {
    document.querySelectorAll('.section--hero [data-d]').forEach(function (el) {
      var d = parseFloat(el.getAttribute('data-d')) || 0;
      el.style.setProperty('--delay', (0.08 + d * 0.09) + 's');
      /* Force a reflow so the transition has a start value, then reveal.
         Deliberately not requestAnimationFrame: rAF never fires while the tab
         is in the background, which would leave the hero blank on a page
         opened in a background tab. */
      void el.offsetWidth;
      el.classList.add('is-in');
    });

    var heroMark = document.querySelector('.hero__mark');
    if (!heroMark) return;

    var runMark = function () {
      try {
        if (heroMark.readyState >= 1) heroMark.currentTime = 0;
        var hp = heroMark.play();
        if (hp && hp.catch) hp.catch(function () {});
      } catch (e) {}
    };

    runMark();
    heroMark.addEventListener('canplay', runMark, { once: true });

    /* browsers stop media in background tabs — pick it back up on return */
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden && heroMark.paused) runMark();
    });
  }

  startHero();

  /* ---------------------------------------------------------
     Scroll reveals
     --------------------------------------------------------- */
  var revealables = document.querySelectorAll('.reveal:not([data-d])');

  if ('IntersectionObserver' in window && !reduced) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        var el = entry.target;
        var siblings = Array.prototype.slice.call(el.parentElement.children).filter(function (n) {
          return n.classList.contains('reveal');
        });
        var i = Math.max(0, siblings.indexOf(el));
        el.style.setProperty('--delay', Math.min(i * 0.08, 0.4) + 's');
        el.classList.add('is-in');
        io.unobserve(el);
      });
    }, { rootMargin: '0px 0px -12% 0px', threshold: 0.12 });

    revealables.forEach(function (el) { io.observe(el); });
  } else {
    revealables.forEach(function (el) { el.classList.add('is-in'); });
  }

  /* ---------------------------------------------------------
     Sequence rail — page scroll drives the playhead
     --------------------------------------------------------- */
  var rail = document.getElementById('rail');
  var railTicks = document.getElementById('railTicks');
  var railMarkers = document.getElementById('railMarkers');
  var railFill = document.getElementById('railFill');
  var progressBar = document.getElementById('progressBar');
  var topbar = document.querySelector('.topbar');

  /* sprocket ticks down the track */
  if (railTicks) {
    var html = '';
    for (var i = 0; i <= 24; i++) {
      html += '<i style="top:' + (i / 24 * 100) + '%"></i>';
    }
    railTicks.innerHTML = html;
  }

  /* section markers, positioned by real scroll offset */
  var marked = Array.prototype.slice.call(document.querySelectorAll('[data-marker]'));
  var markerEls = [];

  function buildMarkers() {
    if (!railMarkers) return;
    var max = document.documentElement.scrollHeight - window.innerHeight;
    if (max <= 0) return;
    railMarkers.innerHTML = '';
    markerEls = marked.map(function (sec) {
      var pct = Math.min(100, Math.max(0, (sec.offsetTop / max) * 100));
      var el = document.createElement('div');
      el.className = 'rail__marker';
      el.style.top = pct + '%';
      el.innerHTML = '<span>' + sec.getAttribute('data-marker') + '</span>';
      railMarkers.appendChild(el);
      return { el: el, pct: pct };
    });
  }

  var ticking = false;

  function update() {
    ticking = false;
    var max = document.documentElement.scrollHeight - window.innerHeight;
    var p = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;

    if (railFill) railFill.style.height = (p * 100) + '%';
    if (progressBar) progressBar.style.width = (p * 100) + '%';

    markerEls.forEach(function (m) {
      m.el.classList.toggle('is-past', p * 100 >= m.pct - 0.4);
    });

    if (topbar) topbar.classList.toggle('is-stuck', window.scrollY > 40);
  }

  function onScroll() {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(update);
  }

  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', function () { buildMarkers(); update(); }, { passive: true });
  window.addEventListener('load', function () { buildMarkers(); update(); });
  buildMarkers();
  update();

  /* ---------------------------------------------------------
     Work cards — muted preview on hover, full player on click
     --------------------------------------------------------- */
  var player = document.getElementById('player');
  var playerVideo = document.getElementById('playerVideo');
  var playerTitle = document.getElementById('playerTitle');
  var playerClose = document.getElementById('playerClose');
  var lastFocus = null;

  function openPlayer(src, title, trigger) {
    if (!player || !playerVideo) return;
    lastFocus = trigger || null;

    playerVideo.src = src;
    playerVideo.currentTime = 0;
    playerVideo.muted = false;
    playerVideo.volume = 1;
    if (playerTitle) playerTitle.textContent = title || '';

    player.hidden = false;
    document.body.classList.add('is-locked');
    requestAnimationFrame(function () { player.classList.add('is-open'); });

    var pr = playerVideo.play();
    if (pr && pr.catch) {
      /* if the browser refuses unmuted autoplay, fall back to muted so the
         piece still starts — the controls let the viewer turn sound on */
      pr.catch(function () {
        playerVideo.muted = true;
        var retry = playerVideo.play();
        if (retry && retry.catch) retry.catch(function () {});
      });
    }

    if (playerClose) playerClose.focus();
  }

  function closePlayer() {
    if (!player || player.hidden) return;
    player.classList.remove('is-open');
    document.body.classList.remove('is-locked');
    playerVideo.pause();

    setTimeout(function () {
      player.hidden = true;
      playerVideo.removeAttribute('src');
      playerVideo.load();
    }, 350);

    if (lastFocus) { lastFocus.focus(); lastFocus = null; }
  }

  if (playerClose) playerClose.addEventListener('click', closePlayer);

  if (player) {
    player.addEventListener('click', function (e) {
      if (e.target === player) closePlayer();
    });
  }

  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') closePlayer();
  });

  document.querySelectorAll('.card').forEach(function (card) {
    var src = card.getAttribute('data-video');
    var title = card.getAttribute('data-title');
    if (!src) return;

    var preview = card.querySelector('.card__media video');

    card.querySelectorAll('.card__media, .card__open').forEach(function (btn) {
      btn.addEventListener('click', function () { openPlayer(src, title, btn); });
    });

    if (!preview) return;

    function play() {
      var pr = preview.play();
      if (pr && pr.catch) pr.catch(function () {});
    }
    function stop() {
      preview.pause();
      /* load() resets the element so the chosen poster frame comes back —
         pausing alone would leave the card sitting on frame 0 */
      preview.load();
    }

    card.addEventListener('mouseenter', play);
    card.addEventListener('mouseleave', stop);
    card.addEventListener('focusin', play);
    card.addEventListener('focusout', stop);
  });

  /* ---------------------------------------------------------
     Contact framing animation — plays when the section arrives
     --------------------------------------------------------- */
  var frameVid = document.querySelector('.contact__frame');
  if (frameVid && 'IntersectionObserver' in window) {
    var fio = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          var pr = frameVid.play();
          if (pr && pr.catch) pr.catch(function () {});
        } else {
          frameVid.pause();
        }
      });
    }, { threshold: 0.3 });
    fio.observe(frameVid);
  }
})();
