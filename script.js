/* =========================================================
   Mykhailo Boltovskyi — QA Engineer
   Vanilla JS. No dependencies.
   ========================================================= */
(function () {
  'use strict';

  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---- 1. Scroll reveal ------------------------------------------------ */
  var revealables = document.querySelectorAll('.reveal');

  if (reduceMotion || !('IntersectionObserver' in window)) {
    revealables.forEach(function (el) { el.classList.add('is-visible'); });
  } else {
    var revealObserver = new IntersectionObserver(function (entries, obs) {
      entries.forEach(function (entry, i) {
        if (!entry.isIntersecting) return;
        var el = entry.target;
        el.style.transitionDelay = Math.min(i * 45, 180) + 'ms';
        el.classList.add('is-visible');
        obs.unobserve(el);
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.12 });

    revealables.forEach(function (el) { revealObserver.observe(el); });
  }

  /* ---- 2. Case study accordions --------------------------------------- */
  document.querySelectorAll('.case-head').forEach(function (head) {
    head.addEventListener('click', function () {
      var card = head.closest('.case');
      var open = head.getAttribute('aria-expanded') === 'true';
      head.setAttribute('aria-expanded', String(!open));
      card.classList.toggle('is-open', !open);
    });
  });

  /* ---- 3. Nav scroll-spy ---------------------------------------------- */
  var navLinks = Array.prototype.slice.call(document.querySelectorAll('.site-nav a'));
  var sections = navLinks
    .map(function (link) { return document.querySelector(link.getAttribute('href')); })
    .filter(Boolean);

  if ('IntersectionObserver' in window && sections.length) {
    var spy = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        navLinks.forEach(function (link) {
          link.classList.toggle('is-current', link.getAttribute('href') === '#' + entry.target.id);
        });
      });
    }, { rootMargin: '-45% 0px -50% 0px', threshold: 0 });

    sections.forEach(function (section) { spy.observe(section); });
  }

  /* ---- 4. Copy email --------------------------------------------------- */
  var copyBtn = document.getElementById('copy-email');

  if (copyBtn) {
    var label = copyBtn.querySelector('[data-copy-label]');
    var idleText = label.textContent;
    var resetTimer;

    copyBtn.addEventListener('click', function () {
      var email = copyBtn.dataset.email;

      var done = function (ok) {
        label.textContent = ok ? 'Copied ✓' : email;
        clearTimeout(resetTimer);
        resetTimer = setTimeout(function () { label.textContent = idleText; }, 2200);
      };

      if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(email).then(function () { done(true); }, function () { done(false); });
        return;
      }

      // Fallback for non-secure contexts (file://, plain http)
      var scratch = document.createElement('textarea');
      scratch.value = email;
      scratch.setAttribute('readonly', '');
      scratch.style.cssText = 'position:absolute;left:-9999px;top:0;';
      document.body.appendChild(scratch);
      scratch.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      document.body.removeChild(scratch);
      done(ok);
    });
  }
})();
