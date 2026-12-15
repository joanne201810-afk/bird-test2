(function () {
  'use strict';

  var DATA = window.AVIAN_ATLAS_DATA;
  var STORAGE_FAVORITES_KEY = 'world_birds_atlas_favorites_v1';
  var STORAGE_NOTES_KEY = 'world_birds_atlas_notes_v1';

  var STATUS_RISK_ORDER = {
    CR: 5,
    EN: 4,
    VU: 3,
    NT: 2,
    LC: 1
  };

  var state = {
    continent: 'all',
    search: '',
    habitat: 'all',
    status: 'all',
    sort: 'accession',
    favoritesOnly: false,
    favorites: loadJsonStorage(STORAGE_FAVORITES_KEY, []),
    notes: loadJsonStorage(STORAGE_NOTES_KEY, {}),
    activeBirdId: null,
    lastAtlasScrollY: 0
  };

  var els = {};

  function loadJsonStorage(key, fallback) {
    try {
      var raw = window.localStorage.getItem(key);
      if (!raw) return fallback;
      var parsed = JSON.parse(raw);
      return parsed !== null && typeof parsed === 'object' ? parsed : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function saveFavorites() {
    try {
      window.localStorage.setItem(STORAGE_FAVORITES_KEY, JSON.stringify(state.favorites));
    } catch (e) {
      // Ignore storage quota errors cleanly
    }
  }

  function saveNotes() {
    try {
      window.localStorage.setItem(STORAGE_NOTES_KEY, JSON.stringify(state.notes));
    } catch (e) {
      // Ignore storage quota errors cleanly
    }
  }

  function escapeHtml(text) {
    return String(text)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function isFavorite(birdId) {
    return state.favorites.indexOf(birdId) !== -1;
  }

  function toggleFavorite(birdId) {
    var idx = state.favorites.indexOf(birdId);
    if (idx === -1) {
      state.favorites.push(birdId);
    } else {
      state.favorites.splice(idx, 1);
    }
    saveFavorites();
    renderAllDynamicViews();
  }

  function getBirdById(birdId) {
    for (var i = 0; i < DATA.birds.length; i++) {
      if (DATA.birds[i].id === birdId) return DATA.birds[i];
    }
    return null;
  }

  function getFilteredBirds() {
    var query = state.search.trim().toLowerCase();
    var filtered = DATA.birds.filter(function (bird) {
      if (state.continent !== 'all' && bird.continent !== state.continent) {
        return false;
      }
      if (state.habitat !== 'all' && bird.habitat !== state.habitat) {
        return false;
      }
      if (state.status !== 'all' && bird.statusCode !== state.status) {
        return false;
      }
      if (state.favoritesOnly && !isFavorite(bird.id)) {
        return false;
      }
      if (query) {
        var haystack = [
          bird.nameZh,
          bird.nameEn,
          bird.scientific,
          bird.family,
          bird.order,
          bird.region,
          bird.continentLabel,
          bird.habitat
        ]
          .join(' ')
          .toLowerCase();
        if (haystack.indexOf(query) === -1) {
          return false;
        }
      }
      return true;
    });

    filtered.sort(function (a, b) {
      if (state.sort === 'wingspan-desc') {
        return b.wingspanCm - a.wingspanCm || b.lengthCm - a.lengthCm;
      }
      if (state.sort === 'length-desc') {
        return b.lengthCm - a.lengthCm;
      }
      if (state.sort === 'status-risk') {
        return (STATUS_RISK_ORDER[b.statusCode] || 0) - (STATUS_RISK_ORDER[a.statusCode] || 0);
      }
      return a.accession.localeCompare(b.accession);
    });

    return filtered;
  }

  function createFallbackMarkup(bird) {
    return (
      '<div class="media-fallback">' +
      '<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">' +
      '<path d="M12 44c8-14 18-24 34-26l6-6-2 10c4 4 4 12-2 18-8 8-22 10-36 4z" />' +
      '<circle cx="44" cy="24" r="1.8" fill="currentColor" />' +
      '<path d="M22 48l-4 8M30 49l-2 7" stroke-linecap="round" />' +
      '</svg>' +
      '<span>' + escapeHtml(bird.nameZh) + ' · ' + escapeHtml(bird.scientific) + '</span>' +
      '</div>'
    );
  }

  function attachImageFallbacks(container) {
    var imgs = container.querySelectorAll('img[data-bird-id]');
    imgs.forEach(function (img) {
      img.addEventListener('error', function () {
        var bird = getBirdById(img.getAttribute('data-bird-id'));
        if (!bird || !img.parentNode) return;
        img.parentNode.innerHTML = createFallbackMarkup(bird);
      });
    });
  }

  function renderContinentTabs() {
    var html = DATA.continents
      .map(function (cont) {
        var count =
          cont.id === 'all'
            ? DATA.birds.length
            : DATA.birds.filter(function (b) {
                return b.continent === cont.id;
              }).length;
        var activeClass = state.continent === cont.id ? ' is-active' : '';
        return (
          '<button type="button" role="tab" class="tab-btn' +
          activeClass +
          '" data-continent="' +
          cont.id +
          '" aria-selected="' +
          (state.continent === cont.id ? 'true' : 'false') +
          '">' +
          '<span>' +
          escapeHtml(cont.label) +
          '</span>' +
          '<span class="tab-count">' +
          count +
          '</span>' +
          '</button>'
        );
      })
      .join('');
    els.continentTabs.innerHTML = html;
  }

  function renderBirdsGrid() {
    var list = getFilteredBirds();
    var hasActiveFilters =
      state.continent !== 'all' ||
      state.search.trim() !== '' ||
      state.habitat !== 'all' ||
      state.status !== 'all' ||
      state.favoritesOnly;

    els.resultsCount.textContent =
      '顯示 ' + list.length + ' 筆標本紀錄（共 ' + DATA.birds.length + ' 種）';
    els.resetFiltersBtn.hidden = !hasActiveFilters;

    if (list.length === 0) {
      els.birdsGrid.innerHTML = '';
      els.emptyState.hidden = false;
      return;
    }

    els.emptyState.hidden = true;
    var cardsHtml = list
      .map(function (bird) {
        var saved = isFavorite(bird.id);
        var wingspanText = bird.wingspanCm > 0 ? '翼展 ' + bird.wingspanCm + ' cm' : '不飛行鳥類';
        return (
          '<article class="bird-card" data-id="' +
          escapeHtml(bird.id) +
          '">' +
          '<div class="card-media" data-open-bird="' +
          escapeHtml(bird.id) +
          '" tabindex="0" role="button" aria-label="開啟 ' +
          escapeHtml(bird.nameZh) +
          ' 詳細標本資料">' +
          '<img src="' +
          escapeHtml(bird.image) +
          '" alt="' +
          escapeHtml(bird.nameZh + ' (' + bird.scientific + ')') +
          '" data-bird-id="' +
          escapeHtml(bird.id) +
          '" referrerpolicy="no-referrer" loading="lazy" />' +
          '</div>' +
          '<div class="card-body">' +
          '<p class="card-meta-line">' +
          '<span>' +
          escapeHtml(bird.continentLabel) +
          '</span>' +
          '<span aria-hidden="true">·</span>' +
          '<span>' +
          escapeHtml(bird.habitat) +
          '</span>' +
          '<span aria-hidden="true">·</span>' +
          '<span class="status-inline" data-code="' +
          escapeHtml(bird.statusCode) +
          '">' +
          escapeHtml(bird.statusLabel) +
          '</span>' +
          '</p>' +
          '<button type="button" class="card-title-btn" data-open-bird="' +
          escapeHtml(bird.id) +
          '">' +
          '<h3 class="card-title">' +
          escapeHtml(bird.nameZh) +
          '</h3>' +
          '</button>' +
          '<p class="card-scientific">' +
          escapeHtml(bird.scientific) +
          ' · ' +
          escapeHtml(bird.nameEn) +
          '</p>' +
          '<p class="card-summary">' +
          escapeHtml(bird.summary) +
          '</p>' +
          '<div class="card-footer">' +
          '<span class="card-metrics tabular-nums">體長 ' +
          bird.lengthCm +
          ' cm · ' +
          wingspanText +
          '</span>' +
          '<div class="card-actions">' +
          '<button type="button" class="save-btn' +
          (saved ? ' is-saved' : '') +
          '" data-toggle-save="' +
          escapeHtml(bird.id) +
          '" aria-pressed="' +
          (saved ? 'true' : 'false') +
          '">' +
          '<svg viewBox="0 0 20 20" fill="' +
          (saved ? 'currentColor' : 'none') +
          '" stroke="currentColor" stroke-width="1.6" aria-hidden="true">' +
          '<path d="M5 3.5h10a.5.5 0 0 1 .5.5v13l-5.5-3.6L4.5 17V4a.5.5 0 0 1 .5-.5z" />' +
          '</svg>' +
          '<span>' +
          (saved ? '已收藏' : '收藏') +
          '</span>' +
          '</button>' +
          '</div>' +
          '</div>' +
          '</div>' +
          '</article>'
        );
      })
      .join('');

    els.birdsGrid.innerHTML = cardsHtml;
    attachImageFallbacks(els.birdsGrid);
  }

  function renderHabitatsAndWingspan() {
    var habitatsHtml = DATA.habitats
      .map(function (hab) {
        var count = DATA.birds.filter(function (b) {
          return b.habitat === hab.id;
        }).length;
        return (
          '<button type="button" class="habitat-card" data-filter-habitat="' +
          escapeHtml(hab.id) +
          '">' +
          '<span class="habitat-meta tabular-nums">' +
          escapeHtml(hab.en) +
          ' · ' +
          count +
          ' 種標本</span>' +
          '<h3 class="habitat-name">' +
          escapeHtml(hab.id) +
          '</h3>' +
          '<p class="habitat-desc">' +
          escapeHtml(hab.desc) +
          '</p>' +
          '</button>'
        );
      })
      .join('');
    els.habitatsGrid.innerHTML = habitatsHtml;

    var flyingBirds = DATA.birds
      .filter(function (b) {
        return b.wingspanCm > 0;
      })
      .sort(function (a, b) {
        return b.wingspanCm - a.wingspanCm;
      });
    var maxSpan = flyingBirds[0] ? flyingBirds[0].wingspanCm : 350;

    // Pick 9 representative species across the full wingspan range
    var pickedIds = [
      'wandering-albatross',
      'shoebill',
      'red-crowned-crane',
      'bald-eagle',
      'secretarybird',
      'indian-peafowl',
      'scarlet-macaw',
      'barn-owl',
      'taiwan-blue-magpie',
      'common-kingfisher'
    ];
    var chartBirds = flyingBirds.filter(function (b) {
      return pickedIds.indexOf(b.id) !== -1;
    });

    var chartHtml = chartBirds
      .map(function (bird) {
        var pct = Math.max(6, Math.round((bird.wingspanCm / maxSpan) * 100));
        return (
          '<button type="button" class="wingspan-row" data-open-bird="' +
          escapeHtml(bird.id) +
          '">' +
          '<span class="wingspan-label">' +
          escapeHtml(bird.nameZh) +
          '</span>' +
          '<span class="wingspan-track">' +
          '<span class="wingspan-fill" style="width:' +
          pct +
          '%"></span>' +
          '</span>' +
          '<span class="wingspan-val tabular-nums">' +
          bird.wingspanCm +
          ' cm</span>' +
          '</button>'
        );
      })
      .join('');
    els.wingspanChart.innerHTML = chartHtml;
  }

  function renderNotebook() {
    var savedIds = state.favorites.slice();
    Object.keys(state.notes).forEach(function (id) {
      if (state.notes[id] && state.notes[id].trim() && savedIds.indexOf(id) === -1) {
        savedIds.push(id);
      }
    });

    els.kpiSavedCount.textContent = String(savedIds.length);

    if (savedIds.length === 0) {
      els.notebookList.innerHTML =
        '<div class="notebook-empty">' +
        '<p>目前尚未收藏任何鳥類標本或撰寫觀察筆記。點擊圖錄卡片上的「收藏」或進入標本頁撰寫心得，紀錄將自動保存於您的瀏覽器。</p>' +
        '</div>';
      return;
    }

    var html = savedIds
      .map(function (id) {
        var bird = getBirdById(id);
        if (!bird) return '';
        var noteText = state.notes[id] ? state.notes[id].trim() : '';
        return (
          '<article class="notebook-entry">' +
          '<img class="notebook-thumb" src="' +
          escapeHtml(bird.image) +
          '" alt="' +
          escapeHtml(bird.nameZh) +
          '" referrerpolicy="no-referrer" loading="lazy" />' +
          '<div>' +
          '<div class="notebook-entry-head">' +
          '<h3 class="notebook-entry-title">' +
          escapeHtml(bird.nameZh) +
          '</h3>' +
          '<span class="tabular-nums" style="font-size:0.78rem;color:var(--ink-muted)">' +
          escapeHtml(bird.accession) +
          '</span>' +
          '</div>' +
          '<p style="margin:0;font-size:0.82rem;color:var(--ink-muted)">' +
          escapeHtml(bird.continentLabel + ' · ' + bird.scientific) +
          '</p>' +
          '<p class="notebook-note-text">' +
          (noteText
            ? escapeHtml(noteText)
            : '已加入收藏標本清單，點擊下方連結可補充野外觀察筆記。') +
          '</p>' +
          '<div class="notebook-entry-actions">' +
          '<button type="button" class="btn-link" data-open-bird="' +
          escapeHtml(bird.id) +
          '">開啟標本與編輯筆記</button>' +
          '<button type="button" class="btn-link" style="color:var(--ink-muted)" data-remove-saved="' +
          escapeHtml(bird.id) +
          '">移除收藏</button>' +
          '</div>' +
          '</div>' +
          '</article>'
        );
      })
      .join('');

    els.notebookList.innerHTML = html;
  }

  function renderDetailView(bird) {
    var saved = isFavorite(bird.id);
    var currentNote = state.notes[bird.id] || '';
    var wingspanStr =
      bird.wingspanCm > 0 ? bird.wingspanCm + ' cm' : '不具飛行能力（走禽 / 水棲）';

    var detailHtml =
      '<div class="specimen-viewer">' +
      '<div class="specimen-frame" id="detail-zoom-trigger" tabindex="0" role="button" aria-label="點擊放大檢視 ' +
      escapeHtml(bird.nameZh) +
      ' 標本照片">' +
      '<img src="' +
      escapeHtml(bird.image) +
      '" alt="' +
      escapeHtml(bird.nameZh + ' (' + bird.scientific + ')') +
      '" data-bird-id="' +
      escapeHtml(bird.id) +
      '" referrerpolicy="no-referrer" />' +
      '</div>' +
      '<div class="specimen-toolbar">' +
      '<span class="specimen-path tabular-nums">圖檔路徑：' +
      escapeHtml(bird.image) +
      '</span>' +
      '<button type="button" class="btn-link" id="detail-zoom-btn">放大檢視圖版</button>' +
      '</div>' +
      '<p class="figure-caption">' +
      escapeHtml(bird.credit) +
      '</p>' +
      '</div>' +
      '<div class="detail-info">' +
      '<p class="detail-accession tabular-nums">' +
      escapeHtml(bird.accession + ' · ' + bird.continentLabel) +
      '</p>' +
      '<h1 class="detail-title" id="detail-title">' +
      escapeHtml(bird.nameZh) +
      '</h1>' +
      '<p class="detail-subtitle"><em>' +
      escapeHtml(bird.scientific) +
      '</em> · ' +
      escapeHtml(bird.nameEn) +
      '</p>' +
      '<p class="detail-essay">' +
      escapeHtml(bird.essay) +
      '</p>' +
      '<dl class="accession-dl">' +
      '<div class="accession-row"><dt>分類位階</dt><dd>' +
      escapeHtml(bird.order + ' / ' + bird.family) +
      '</dd></div>' +
      '<div class="accession-row"><dt>主要分布區</dt><dd>' +
      escapeHtml(bird.region) +
      '</dd></div>' +
      '<div class="accession-row"><dt>生態棲地</dt><dd>' +
      escapeHtml(bird.habitat) +
      '</dd></div>' +
      '<div class="accession-row"><dt>保育等級</dt><dd class="status-inline" data-code="' +
      escapeHtml(bird.statusCode) +
      '">' +
      escapeHtml(bird.statusLabel) +
      '</dd></div>' +
      '<div class="accession-row"><dt>體長與翼展</dt><dd class="tabular-nums">體長 ' +
      bird.lengthCm +
      ' cm · 翼展 ' +
      escapeHtml(wingspanStr) +
      '</dd></div>' +
      '<div class="accession-row"><dt>食性與覓食</dt><dd>' +
      escapeHtml(bird.diet) +
      '</dd></div>' +
      '<div class="accession-row"><dt>鳴聲特徵</dt><dd>' +
      escapeHtml(bird.call) +
      '</dd></div>' +
      '</dl>' +
      '<div class="field-note-box">' +
      '<div class="field-note-head">' +
      '<h2 class="field-note-title">個人觀察筆記</h2>' +
      '<button type="button" class="save-btn' +
      (saved ? ' is-saved' : '') +
      '" id="detail-save-btn" aria-pressed="' +
      (saved ? 'true' : 'false') +
      '">' +
      (saved ? '已收藏標本' : '收藏此標本') +
      '</button>' +
      '</div>' +
      '<label for="detail-note-input" class="sr-only">輸入個人野外觀察筆記</label>' +
      '<textarea id="detail-note-input" class="field-note-textarea" placeholder="記錄目擊地點、羽色特徵或延伸觀察心得...">' +
      escapeHtml(currentNote) +
      '</textarea>' +
      '<div class="field-note-footer">' +
      '<span class="note-saved-hint" id="note-saved-hint">筆記會即時自動保存於本機</span>' +
      '<button type="button" class="btn btn-primary" id="save-note-btn">儲存筆記</button>' +
      '</div>' +
      '</div>' +
      '</div>';

    els.detailContent.innerHTML = detailHtml;
    attachImageFallbacks(els.detailContent);

    var zoomBtn = document.getElementById('detail-zoom-btn');
    var zoomTrigger = document.getElementById('detail-zoom-trigger');
    if (zoomBtn) {
      zoomBtn.addEventListener('click', function () {
        openLightbox(bird);
      });
    }
    if (zoomTrigger) {
      zoomTrigger.addEventListener('click', function () {
        openLightbox(bird);
      });
      zoomTrigger.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openLightbox(bird);
        }
      });
    }

    var detailSaveBtn = document.getElementById('detail-save-btn');
    if (detailSaveBtn) {
      detailSaveBtn.addEventListener('click', function () {
        toggleFavorite(bird.id);
        renderDetailView(bird);
      });
    }

    var noteInput = document.getElementById('detail-note-input');
    var saveNoteBtn = document.getElementById('save-note-btn');
    var noteHint = document.getElementById('note-saved-hint');
    var commitNote = function () {
      state.notes[bird.id] = noteInput.value;
      if (noteInput.value.trim() && !isFavorite(bird.id)) {
        state.favorites.push(bird.id);
        saveFavorites();
      }
      saveNotes();
      renderNotebook();
      if (noteHint) {
        noteHint.textContent = '已於 ' + new Date().toLocaleTimeString('zh-TW', { hour12: false }) + ' 儲存';
      }
    };
    if (saveNoteBtn && noteInput) {
      saveNoteBtn.addEventListener('click', commitNote);
      noteInput.addEventListener('blur', commitNote);
    }
  }

  function openLightbox(bird) {
    els.lightboxImg.src = bird.image;
    els.lightboxImg.alt = bird.nameZh + ' (' + bird.scientific + ')';
    els.lightboxCaption.textContent =
      bird.nameZh + ' · ' + bird.scientific + ' — ' + bird.credit;
    els.lightbox.hidden = false;
    document.body.style.overflow = 'hidden';
    els.lightboxCloseBtn.focus();
  }

  function closeLightbox() {
    if (els.lightbox.hidden) return;
    els.lightbox.hidden = true;
    els.lightboxImg.src = '';
    document.body.style.overflow = '';
  }

  function navigateToBird(birdId) {
    state.lastAtlasScrollY = window.scrollY || 0;
    window.location.hash = '#/bird/' + birdId;
  }

  function navigateToRandomBird() {
    var pool = DATA.birds.filter(function (b) {
      return b.id !== state.activeBirdId;
    });
    var pick = pool[Math.floor(Math.random() * pool.length)] || DATA.birds[0];
    navigateToBird(pick.id);
  }

  function updateActiveNav(routeKey) {
    var links = document.querySelectorAll('.main-nav .nav-link');
    links.forEach(function (link) {
      var target = link.getAttribute('data-route');
      if (target === routeKey) {
        link.classList.add('is-active');
      } else {
        link.classList.remove('is-active');
      }
    });
  }

  function handleRouteChange() {
    var hash = window.location.hash || '#/overview';
    if (hash.indexOf('#/bird/') === 0) {
      var birdId = decodeURIComponent(hash.slice('#/bird/'.length));
      var bird = getBirdById(birdId);
      if (bird) {
        state.activeBirdId = bird.id;
        els.catalogView.hidden = true;
        els.detailView.hidden = false;
        renderDetailView(bird);
        updateActiveNav('atlas');
        window.scrollTo({ top: 0, behavior: 'auto' });
        return;
      }
    }

    state.activeBirdId = null;
    els.detailView.hidden = true;
    els.catalogView.hidden = false;

    if (hash === '#/atlas') {
      updateActiveNav('atlas');
      scrollToSection('atlas-section');
    } else if (hash === '#/habitats') {
      updateActiveNav('habitats');
      scrollToSection('habitats-section');
    } else if (hash === '#/notebook') {
      updateActiveNav('notebook');
      scrollToSection('notebook-section');
    } else {
      updateActiveNav('overview');
      if (hash === '#/overview') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    }
  }

  function scrollToSection(sectionId) {
    var target = document.getElementById(sectionId);
    if (!target) return;
    target.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function stepBird(delta) {
    if (!state.activeBirdId) return;
    var idx = DATA.birds.findIndex(function (b) {
      return b.id === state.activeBirdId;
    });
    if (idx === -1) return;
    var nextIdx = (idx + delta + DATA.birds.length) % DATA.birds.length;
    navigateToBird(DATA.birds[nextIdx].id);
  }

  function resetAllFilters() {
    state.continent = 'all';
    state.search = '';
    state.habitat = 'all';
    state.status = 'all';
    state.sort = 'accession';
    state.favoritesOnly = false;

    els.searchInput.value = '';
    els.habitatFilter.value = 'all';
    els.statusFilter.value = 'all';
    els.sortSelect.value = 'accession';
    els.favoritesOnlyBtn.setAttribute('aria-pressed', 'false');

    renderContinentTabs();
    renderBirdsGrid();
  }

  function exportNotebookTxt() {
    var savedIds = state.favorites.slice();
    Object.keys(state.notes).forEach(function (id) {
      if (state.notes[id] && state.notes[id].trim() && savedIds.indexOf(id) === -1) {
        savedIds.push(id);
      }
    });

    if (savedIds.length === 0) {
      els.notebookList.innerHTML =
        '<div class="notebook-empty">' +
        '<p>目前尚無收藏或筆記內容可供匯出，請先收藏鳥種或撰寫筆記。</p>' +
        '</div>';
      return;
    }

    var lines = [
      '世界鳥類圖鑑 · 個人野外觀察筆記匯出',
      '匯出時間：' + new Date().toLocaleString('zh-TW'),
      '========================================',
      ''
    ];

    savedIds.forEach(function (id) {
      var bird = getBirdById(id);
      if (!bird) return;
      lines.push(bird.accession + ' | ' + bird.nameZh + ' (' + bird.scientific + ')');
      lines.push('分布洲際：' + bird.continentLabel + ' · 棲地：' + bird.habitat);
      lines.push('觀察筆記：' + (state.notes[id] ? state.notes[id].trim() : '（尚未填寫文字筆記）'));
      lines.push('----------------------------------------');
    });

    var blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'world-birds-field-notes.txt';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  function renderAllDynamicViews() {
    renderContinentTabs();
    renderBirdsGrid();
    renderNotebook();
  }

  function bindEvents() {
    els.continentTabs.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-continent]');
      if (!btn) return;
      state.continent = btn.getAttribute('data-continent');
      renderContinentTabs();
      renderBirdsGrid();
    });

    els.searchInput.addEventListener('input', function () {
      state.search = els.searchInput.value;
      renderBirdsGrid();
    });

    els.habitatFilter.addEventListener('change', function () {
      state.habitat = els.habitatFilter.value;
      renderBirdsGrid();
    });

    els.statusFilter.addEventListener('change', function () {
      state.status = els.statusFilter.value;
      renderBirdsGrid();
    });

    els.sortSelect.addEventListener('change', function () {
      state.sort = els.sortSelect.value;
      renderBirdsGrid();
    });

    els.favoritesOnlyBtn.addEventListener('click', function () {
      state.favoritesOnly = !state.favoritesOnly;
      els.favoritesOnlyBtn.setAttribute('aria-pressed', state.favoritesOnly ? 'true' : 'false');
      renderBirdsGrid();
    });

    els.resetFiltersBtn.addEventListener('click', resetAllFilters);
    els.emptyResetBtn.addEventListener('click', resetAllFilters);

    els.birdsGrid.addEventListener('click', function (e) {
      var saveBtn = e.target.closest('[data-toggle-save]');
      if (saveBtn) {
        e.stopPropagation();
        toggleFavorite(saveBtn.getAttribute('data-toggle-save'));
        return;
      }
      var openEl = e.target.closest('[data-open-bird]');
      if (openEl) {
        navigateToBird(openEl.getAttribute('data-open-bird'));
      }
    });

    els.birdsGrid.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') {
        var mediaEl = e.target.closest('.card-media[data-open-bird]');
        if (mediaEl) {
          e.preventDefault();
          navigateToBird(mediaEl.getAttribute('data-open-bird'));
        }
      }
    });

    els.habitatsGrid.addEventListener('click', function (e) {
      var card = e.target.closest('[data-filter-habitat]');
      if (!card) return;
      state.habitat = card.getAttribute('data-filter-habitat');
      state.continent = 'all';
      els.habitatFilter.value = state.habitat;
      renderContinentTabs();
      renderBirdsGrid();
      window.location.hash = '#/atlas';
    });

    els.wingspanChart.addEventListener('click', function (e) {
      var row = e.target.closest('[data-open-bird]');
      if (!row) return;
      navigateToBird(row.getAttribute('data-open-bird'));
    });

    els.notebookList.addEventListener('click', function (e) {
      var openBtn = e.target.closest('[data-open-bird]');
      if (openBtn) {
        navigateToBird(openBtn.getAttribute('data-open-bird'));
        return;
      }
      var removeBtn = e.target.closest('[data-remove-saved]');
      if (removeBtn) {
        var id = removeBtn.getAttribute('data-remove-saved');
        var idx = state.favorites.indexOf(id);
        if (idx !== -1) state.favorites.splice(idx, 1);
        delete state.notes[id];
        saveFavorites();
        saveNotes();
        renderAllDynamicViews();
      }
    });

    els.randomBirdBtn.addEventListener('click', navigateToRandomBird);
    els.heroRandomBtn.addEventListener('click', navigateToRandomBird);

    els.backToAtlasBtn.addEventListener('click', function () {
      window.location.hash = '#/atlas';
    });

    els.prevBirdBtn.addEventListener('click', function () {
      stepBird(-1);
    });

    els.nextBirdBtn.addEventListener('click', function () {
      stepBird(1);
    });

    els.exportNotesBtn.addEventListener('click', exportNotebookTxt);

    els.lightboxCloseBtn.addEventListener('click', closeLightbox);
    els.lightbox.addEventListener('click', function (e) {
      if (e.target.getAttribute('data-close-lightbox') === 'true') {
        closeLightbox();
      }
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        closeLightbox();
      }
    });

    window.addEventListener('hashchange', handleRouteChange);
  }

  function init() {
    els = {
      catalogView: document.getElementById('catalog-view'),
      detailView: document.getElementById('detail-view'),
      detailContent: document.getElementById('detail-content'),
      continentTabs: document.getElementById('continent-tabs'),
      searchInput: document.getElementById('search-input'),
      habitatFilter: document.getElementById('habitat-filter'),
      statusFilter: document.getElementById('status-filter'),
      sortSelect: document.getElementById('sort-select'),
      favoritesOnlyBtn: document.getElementById('favorites-only-btn'),
      resetFiltersBtn: document.getElementById('reset-filters-btn'),
      emptyResetBtn: document.getElementById('empty-reset-btn'),
      resultsCount: document.getElementById('results-count'),
      birdsGrid: document.getElementById('birds-grid'),
      emptyState: document.getElementById('empty-state'),
      habitatsGrid: document.getElementById('habitats-grid'),
      wingspanChart: document.getElementById('wingspan-chart'),
      notebookList: document.getElementById('notebook-list'),
      kpiSpeciesCount: document.getElementById('kpi-species-count'),
      kpiSavedCount: document.getElementById('kpi-saved-count'),
      randomBirdBtn: document.getElementById('random-bird-btn'),
      heroRandomBtn: document.getElementById('hero-random-btn'),
      backToAtlasBtn: document.getElementById('back-to-atlas-btn'),
      prevBirdBtn: document.getElementById('prev-bird-btn'),
      nextBirdBtn: document.getElementById('next-bird-btn'),
      exportNotesBtn: document.getElementById('export-notes-btn'),
      lightbox: document.getElementById('lightbox'),
      lightboxImg: document.getElementById('lightbox-img'),
      lightboxCaption: document.getElementById('lightbox-caption'),
      lightboxCloseBtn: document.getElementById('lightbox-close-btn')
    };

    els.kpiSpeciesCount.textContent = String(DATA.birds.length);

    renderAllDynamicViews();
    renderHabitatsAndWingspan();
    bindEvents();
    handleRouteChange();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
