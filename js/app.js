(function () {
  'use strict';

  var DATA = window.AVIAN_ATLAS_DATA;
  var AUDIO = window.AVIAN_AUDIO;
  var STORAGE_FAVORITES_KEY = 'world_birds_atlas_favorites_v1';
  var STORAGE_NOTES_KEY = 'world_birds_atlas_notes_v1';
  var STORAGE_QUIZ_BEST_KEY = 'world_birds_atlas_quiz_best_v1';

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
    migration: 'all',
    status: 'all',
    sort: 'accession',
    favoritesOnly: false,
    viewMode: 'grid',
    selectedMapBirdId: null,
    playingBirdId: null,
    ambientEnabled: false,
    ambientScene: 'forest',
    favorites: loadJsonStorage(STORAGE_FAVORITES_KEY, []),
    notes: loadJsonStorage(STORAGE_NOTES_KEY, {}),
    quiz: {
      mode: 'mixed',
      questions: [],
      currentIndex: 0,
      score: 0,
      selectedAnswer: null,
      history: [],
      bestScore: Number(loadJsonStorage(STORAGE_QUIZ_BEST_KEY, 0)) || 0
    },
    activeBirdId: null,
    lastAtlasScrollY: 0
  };

  var SPECTRUM_BAR_COUNT = 52;
  var spectrumState = {
    rafId: null,
    freqData: null,
    barValues: [],
    peakValues: [],
    lastDrawAt: 0
  };
  for (var si = 0; si < SPECTRUM_BAR_COUNT; si++) {
    spectrumState.barValues.push(0);
    spectrumState.peakValues.push(0);
  }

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
      if (state.migration !== 'all' && bird.migrationType !== state.migration) {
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
          bird.habitat,
          bird.migrationType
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

  function formatCoords(lat, lon) {
    var ns = lat >= 0 ? 'N' : 'S';
    var ew = lon >= 0 ? 'E' : 'W';
    return Math.abs(lat).toFixed(1) + '° ' + ns + ', ' + Math.abs(lon).toFixed(1) + '° ' + ew;
  }

  function projectLatLon(lat, lon) {
    return {
      x: ((lon + 180) / 360) * 1000,
      y: ((90 - lat) / 180) * 500
    };
  }

  function updateNowPlayingUI() {
    if (!els.nowPlayingBar) return;
    if (state.playingBirdId) {
      var bird = getBirdById(state.playingBirdId);
      if (bird) {
        els.nowPlayingText.textContent = '鳴聲播放中：' + bird.nameZh;
        els.nowPlayingBar.hidden = false;
        return;
      }
    }
    els.nowPlayingBar.hidden = true;
    els.nowPlayingText.textContent = '';
  }

  function toggleBirdCall(birdId) {
    if (!AUDIO) return;
    var bird = getBirdById(birdId);
    if (!bird) return;

    if (state.playingBirdId === birdId) {
      AUDIO.stopBirdCall();
      state.playingBirdId = null;
      syncCallUI();
      return;
    }

    state.playingBirdId = birdId;
    syncCallUI();
    AUDIO.playBirdCall(bird, function () {
      if (state.playingBirdId === birdId) {
        state.playingBirdId = null;
        syncCallUI();
      }
    });
  }

  function syncCallUI() {
    updateNowPlayingUI();
    renderBirdsGrid();
    if (state.viewMode === 'map') {
      renderMapInspector(getFilteredBirds());
    }
    if (state.activeBirdId) {
      var detailBtn = document.getElementById('detail-call-btn');
      if (detailBtn) {
        var playing = state.playingBirdId === state.activeBirdId;
        detailBtn.classList.toggle('is-playing', playing);
        detailBtn.setAttribute('aria-pressed', playing ? 'true' : 'false');
        var labelSpan = detailBtn.querySelector('.call-btn-label');
        if (labelSpan) {
          labelSpan.textContent = playing ? '停止鳥語音' : '播放鳥語音';
        }
      }
      startDetailSpectrumLoop();
    }
    var quizCallBtn = document.getElementById('quiz-call-btn');
    if (quizCallBtn) {
      var qBirdId = quizCallBtn.getAttribute('data-play-call');
      var qPlaying = state.playingBirdId === qBirdId;
      quizCallBtn.classList.toggle('is-playing', qPlaying);
      quizCallBtn.setAttribute('aria-pressed', qPlaying ? 'true' : 'false');
      var qLabel = quizCallBtn.querySelector('.call-btn-label');
      if (qLabel) {
        qLabel.textContent = qPlaying ? '停止鳥語音' : '播放考題鳥語音';
      }
    }
  }

  function setViewMode(mode) {
    state.viewMode = mode === 'map' ? 'map' : 'grid';
    els.viewGridBtn.classList.toggle('is-active', state.viewMode === 'grid');
    els.viewGridBtn.setAttribute('aria-pressed', state.viewMode === 'grid' ? 'true' : 'false');
    els.viewMapBtn.classList.toggle('is-active', state.viewMode === 'map');
    els.viewMapBtn.setAttribute('aria-pressed', state.viewMode === 'map' ? 'true' : 'false');
    renderBirdsGrid();
  }

  function renderMapInspector(filteredList) {
    if (!els.mapInspector) return;
    var selected = getBirdById(state.selectedMapBirdId);
    var inFiltered = selected && filteredList.some(function (b) { return b.id === selected.id; });
    if (!inFiltered) {
      selected = filteredList[0] || null;
      state.selectedMapBirdId = selected ? selected.id : null;
    }

    if (!selected) {
      els.mapInspector.innerHTML = '';
      return;
    }

    var saved = isFavorite(selected.id);
    var playing = state.playingBirdId === selected.id;
    var coordStr = formatCoords(selected.lat, selected.lon);

    els.mapCoordReadout.textContent =
      selected.nameZh + ' · ' + coordStr + '（顯示 ' + filteredList.length + ' 處熱點）';

    els.mapInspector.innerHTML =
      '<div class="inspector-media">' +
      '<img src="' +
      escapeHtml(selected.image) +
      '" alt="' +
      escapeHtml(selected.nameZh + ' (' + selected.scientific + ')') +
      '" data-bird-id="' +
      escapeHtml(selected.id) +
      '" referrerpolicy="no-referrer" />' +
      '</div>' +
      '<div class="inspector-body">' +
      '<p class="card-meta-line">' +
      '<span>' +
      escapeHtml(selected.continentLabel) +
      '</span>' +
      '<span aria-hidden="true">·</span>' +
      '<span class="tabular-nums">' +
      escapeHtml(coordStr) +
      '</span>' +
      '<span aria-hidden="true">·</span>' +
      '<span>' +
      escapeHtml(selected.migrationType) +
      '</span>' +
      '<span aria-hidden="true">·</span>' +
      '<span class="status-inline" data-code="' +
      escapeHtml(selected.statusCode) +
      '">' +
      escapeHtml(selected.statusLabel) +
      '</span>' +
      '</p>' +
      '<h3 class="inspector-title">' +
      escapeHtml(selected.nameZh) +
      '</h3>' +
      '<p class="card-scientific">' +
      escapeHtml(selected.scientific) +
      ' · ' +
      escapeHtml(selected.nameEn) +
      '</p>' +
      '<p class="inspector-region"><strong>分布區域：</strong>' +
      escapeHtml(selected.region) +
      '</p>' +
      '<p class="inspector-call-note"><strong>鳴聲特徵：</strong>' +
      escapeHtml(selected.call) +
      '</p>' +
      '<div class="inspector-actions">' +
      '<button type="button" class="call-btn' +
      (playing ? ' is-playing' : '') +
      '" data-play-call="' +
      escapeHtml(selected.id) +
      '" aria-pressed="' +
      (playing ? 'true' : 'false') +
      '">' +
      '<span class="wave-bars" aria-hidden="true"><span></span><span></span><span></span></span>' +
      '<span>' +
      (playing ? '停止鳥語音' : '播放鳥語音') +
      '</span>' +
      '</button>' +
      '<button type="button" class="save-btn' +
      (saved ? ' is-saved' : '') +
      '" data-toggle-save="' +
      escapeHtml(selected.id) +
      '" aria-pressed="' +
      (saved ? 'true' : 'false') +
      '">' +
      '<span>' +
      (saved ? '已收藏' : '收藏') +
      '</span>' +
      '</button>' +
      '<button type="button" class="btn btn-primary" data-open-bird="' +
      escapeHtml(selected.id) +
      '">開啟標本詳情</button>' +
      '</div>' +
      '</div>';

    attachImageFallbacks(els.mapInspector);
  }

  function renderMapHotspots(filteredList) {
    if (!els.mapHotspotsLayer) return;

    if (
      !state.selectedMapBirdId ||
      !filteredList.some(function (b) {
        return b.id === state.selectedMapBirdId;
      })
    ) {
      state.selectedMapBirdId = filteredList[0] ? filteredList[0].id : null;
    }

    var halos = [];
    var markers = [];

    filteredList.forEach(function (bird) {
      var pt = projectLatLon(bird.lat, bird.lon);
      var isSelected = bird.id === state.selectedMapBirdId;
      var radius = bird.rangeRadius || 28;

      halos.push(
        '<circle cx="' +
          pt.x.toFixed(1) +
          '" cy="' +
          pt.y.toFixed(1) +
          '" r="' +
          radius +
          '" class="map-hotspot-halo' +
          (isSelected ? ' is-selected' : '') +
          '" />'
      );

      var labelAnchor = pt.x > 840 ? 'end' : 'start';
      var labelDx = pt.x > 840 ? -11 : 11;

      markers.push(
        '<g class="map-marker' +
          (isSelected ? ' is-selected' : '') +
          '" data-map-bird="' +
          escapeHtml(bird.id) +
          '" tabindex="0" role="button" aria-label="' +
          escapeHtml(bird.nameZh + ' ' + formatCoords(bird.lat, bird.lon)) +
          '">' +
          '<circle cx="' +
          pt.x.toFixed(1) +
          '" cy="' +
          pt.y.toFixed(1) +
          '" r="16" class="map-marker-hit" />' +
          '<circle cx="' +
          pt.x.toFixed(1) +
          '" cy="' +
          pt.y.toFixed(1) +
          '" r="' +
          (isSelected ? '7.5' : '6') +
          '" class="map-marker-ring" />' +
          '<circle cx="' +
          pt.x.toFixed(1) +
          '" cy="' +
          pt.y.toFixed(1) +
          '" r="' +
          (isSelected ? '3.8' : '3') +
          '" class="map-marker-core" />' +
          '<text x="' +
          (pt.x + labelDx).toFixed(1) +
          '" y="' +
          (pt.y + 4).toFixed(1) +
          '" text-anchor="' +
          labelAnchor +
          '" class="map-marker-label">' +
          escapeHtml(bird.nameZh) +
          '</text>' +
          '</g>'
      );
    });

    els.mapHotspotsLayer.innerHTML = halos.join('') + markers.join('');
    renderMapInspector(filteredList);
  }

  function renderBirdsGrid() {
    var list = getFilteredBirds();
    var hasActiveFilters =
      state.continent !== 'all' ||
      state.search.trim() !== '' ||
      state.habitat !== 'all' ||
      state.migration !== 'all' ||
      state.status !== 'all' ||
      state.favoritesOnly;

    els.resultsCount.textContent =
      '顯示 ' + list.length + ' 筆標本紀錄（共 ' + DATA.birds.length + ' 種）';
    els.resetFiltersBtn.hidden = !hasActiveFilters;

    if (list.length === 0) {
      els.birdsGrid.innerHTML = '';
      els.birdsGrid.hidden = true;
      els.atlasMapView.hidden = true;
      els.emptyState.hidden = false;
      return;
    }

    els.emptyState.hidden = true;

    if (state.viewMode === 'map') {
      els.birdsGrid.hidden = true;
      els.atlasMapView.hidden = false;
      renderMapHotspots(list);
      return;
    }

    els.atlasMapView.hidden = true;
    els.birdsGrid.hidden = false;

    var cardsHtml = list
      .map(function (bird) {
        var saved = isFavorite(bird.id);
        var playing = state.playingBirdId === bird.id;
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
          '<span>' +
          escapeHtml(bird.migrationType) +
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
          '<button type="button" class="call-btn' +
          (playing ? ' is-playing' : '') +
          '" data-play-call="' +
          escapeHtml(bird.id) +
          '" aria-pressed="' +
          (playing ? 'true' : 'false') +
          '" title="播放 ' +
          escapeHtml(bird.nameZh) +
          ' 鳥語音">' +
          '<span class="wave-bars" aria-hidden="true"><span></span><span></span><span></span></span>' +
          '<span>' +
          (playing ? '停止' : '鳥語音') +
          '</span>' +
          '</button>' +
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

  function shuffleArray(arr) {
    var copy = arr.slice();
    for (var i = copy.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = copy[i];
      copy[i] = copy[j];
      copy[j] = tmp;
    }
    return copy;
  }

  function saveQuizBest(score) {
    if (score > state.quiz.bestScore) {
      state.quiz.bestScore = score;
      try {
        window.localStorage.setItem(STORAGE_QUIZ_BEST_KEY, String(score));
      } catch (e) {
        // Ignore storage error
      }
    }
  }

  function buildQuizQuestions(mode) {
    var continentIds = ['asia', 'europe', 'americas', 'africa', 'oceania', 'antarctica'];
    var sampledBirds = continentIds.map(function (cId) {
      var pool = DATA.birds.filter(function (b) {
        return b.continent === cId;
      });
      return pool[Math.floor(Math.random() * pool.length)];
    });

    sampledBirds = shuffleArray(sampledBirds);

    var mixedPattern = ['visual', 'audio', 'ecology', 'visual', 'audio', 'ecology'];

    return sampledBirds.map(function (bird, idx) {
      var qType = mode === 'mixed' ? mixedPattern[idx % mixedPattern.length] : mode;

      if (qType === 'ecology') {
        var askContinent = idx % 2 === 0;
        if (askContinent) {
          var otherContinents = shuffleArray(
            DATA.continents.filter(function (c) {
              return c.id !== 'all' && c.id !== bird.continent;
            })
          ).slice(0, 3);
          var contOptions = shuffleArray(
            [{ value: bird.continent, main: bird.continentLabel, sub: bird.continent.toUpperCase() }].concat(
              otherContinents.map(function (c) {
                return { value: c.id, main: c.label, sub: c.en };
              })
            )
          );
          return {
            type: 'ecology',
            typeLabel: '洲際分布題',
            bird: bird,
            prompt: '觀察圖中的「' + bird.nameZh + '」，牠主要自然分布於下列哪一個洲際？',
            correctValue: bird.continent,
            options: contOptions,
            fact: bird.nameZh + '（' + bird.scientific + '）主要棲息於' + bird.continentLabel + '：' + bird.region + '。'
          };
        }

        var otherHabitats = shuffleArray(
          DATA.habitats.filter(function (h) {
            return h.id !== bird.habitat;
          })
        ).slice(0, 3);
        var habOptions = shuffleArray(
          [{ value: bird.habitat, main: bird.habitat, sub: '主要棲地' }].concat(
            otherHabitats.map(function (h) {
              return { value: h.id, main: h.id, sub: h.en };
            })
          )
        );
        return {
          type: 'ecology',
          typeLabel: '棲地生態題',
          bird: bird,
          prompt: '「' + bird.nameZh + '」最依賴下列哪一種生態棲地環境？',
          correctValue: bird.habitat,
          options: habOptions,
          fact: bird.summary + '（主要分布：' + bird.region + '）'
        };
      }

      var distractors = shuffleArray(
        DATA.birds.filter(function (b) {
          return b.id !== bird.id;
        })
      ).slice(0, 3);

      var speciesOptions = shuffleArray(
        [bird].concat(distractors).map(function (b) {
          return {
            value: b.id,
            main: b.nameZh,
            sub: b.scientific
          };
        })
      );

      if (qType === 'audio') {
        return {
          type: 'audio',
          typeLabel: '聽聲辨鳥題',
          bird: bird,
          prompt: '請點擊左側播放鳥語音，判斷這段鳴叫聲屬於哪一種鳥類？',
          correctValue: bird.id,
          options: speciesOptions,
          fact: bird.nameZh + '（' + bird.continentLabel + '）的鳴聲特徵：' + bird.call + '。'
        };
      }

      return {
        type: 'visual',
        typeLabel: '標本看圖題',
        bird: bird,
        prompt: '請辨識左側標本影像所拍攝的是哪一種世界代表性鳥類？',
        correctValue: bird.id,
        options: speciesOptions,
        fact: bird.nameZh + '屬於' + bird.family + '，' + bird.summary
      };
    });
  }

  function startNewQuiz(mode) {
    if (AUDIO) {
      AUDIO.stopBirdCall();
      state.playingBirdId = null;
      updateNowPlayingUI();
    }
    if (mode) {
      state.quiz.mode = mode;
    }
    state.quiz.questions = buildQuizQuestions(state.quiz.mode);
    state.quiz.currentIndex = 0;
    state.quiz.score = 0;
    state.quiz.selectedAnswer = null;
    state.quiz.history = [];
    renderQuiz();
  }

  function renderQuizModeTabs() {
    if (!els.quizModeTabs) return;
    var btns = els.quizModeTabs.querySelectorAll('[data-quiz-mode]');
    btns.forEach(function (btn) {
      var isActive = btn.getAttribute('data-quiz-mode') === state.quiz.mode;
      btn.classList.toggle('is-active', isActive);
      btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
    });
  }

  function renderQuiz() {
    if (!els.quizStage) return;
    renderQuizModeTabs();

    var qState = state.quiz;
    var total = qState.questions.length;
    els.quizBestText.textContent = '最高紀錄 ' + qState.bestScore + ' / ' + total;

    if (qState.currentIndex >= total) {
      els.quizProgressText.textContent = '測驗完成 · 總分 ' + qState.score + ' / ' + total;
      var pct = Math.round((qState.score / total) * 100);
      var summaryTitle =
        qState.score >= 5
          ? '卓越的鳥類博物學觀察家'
          : qState.score >= 3
          ? '具備良好的全球鳥類辨識力'
          : '完成全球鳥類生態探索挑戰';

      var reviewHtml = qState.history
        .map(function (entry) {
          return (
            '<div class="quiz-review-item">' +
            '<img class="quiz-review-thumb" src="' +
            escapeHtml(entry.bird.image) +
            '" alt="' +
            escapeHtml(entry.bird.nameZh) +
            '" referrerpolicy="no-referrer" loading="lazy" />' +
            '<div class="quiz-review-info">' +
            '<p class="quiz-review-name">' +
            escapeHtml(entry.bird.nameZh) +
            '</p>' +
            '<p class="quiz-review-status ' +
            (entry.isCorrect ? 'is-correct' : 'is-wrong') +
            '">' +
            (entry.isCorrect ? '✓ 答對' : '✕ 答錯') +
            ' · ' +
            escapeHtml(entry.bird.continentLabel) +
            '</p>' +
            '</div>' +
            '<button type="button" class="btn-link" data-open-bird="' +
            escapeHtml(entry.bird.id) +
            '">檢視</button>' +
            '</div>'
          );
        })
        .join('');

      els.quizStage.innerHTML =
        '<div class="quiz-summary">' +
        '<div class="quiz-summary-top">' +
        '<div>' +
        '<p class="quiz-meta-line">測驗結算 · 涵蓋全球六大洲際標本</p>' +
        '<h3 class="section-title">' +
        summaryTitle +
        '</h3>' +
        '<p class="quiz-summary-score tabular-nums">本次得分 ' +
        qState.score +
        ' / ' +
        total +
        '（正確率 ' +
        pct +
        '%）</p>' +
        '</div>' +
        '<button type="button" class="btn btn-primary" id="quiz-play-again-btn">再測驗一回合</button>' +
        '</div>' +
        '<div class="quiz-review-grid">' +
        reviewHtml +
        '</div>' +
        '</div>';
      return;
    }

    var currentQ = qState.questions[qState.currentIndex];
    var bird = currentQ.bird;
    var answered = qState.selectedAnswer !== null;
    var isCorrect = answered && qState.selectedAnswer === currentQ.correctValue;
    var isPlaying = state.playingBirdId === bird.id;

    els.quizProgressText.textContent =
      '第 ' + (qState.currentIndex + 1) + ' / ' + total + ' 題 · 得分 ' + qState.score;

    var stimulusHtml = '';
    if (currentQ.type === 'audio' && !answered) {
      stimulusHtml =
        '<div class="quiz-audio-stage">' +
        '<p class="quiz-audio-hint">分布線索：' +
        escapeHtml(bird.continentLabel + ' · ' + bird.habitat) +
        '</p>' +
        '<button type="button" id="quiz-call-btn" class="call-btn' +
        (isPlaying ? ' is-playing' : '') +
        '" data-play-call="' +
        escapeHtml(bird.id) +
        '" aria-pressed="' +
        (isPlaying ? 'true' : 'false') +
        '">' +
        '<span class="wave-bars" aria-hidden="true"><span></span><span></span><span></span></span>' +
        '<span class="call-btn-label">' +
        (isPlaying ? '停止鳥語音' : '播放考題鳥語音') +
        '</span>' +
        '</button>' +
        '<p class="quiz-audio-clue">聲音筆記提示：' +
        escapeHtml(bird.call) +
        '</p>' +
        '</div>';
    } else {
      stimulusHtml =
        '<img class="quiz-stimulus-img" src="' +
        escapeHtml(bird.image) +
        '" alt="考題鳥類標本影像" data-bird-id="' +
        escapeHtml(bird.id) +
        '" referrerpolicy="no-referrer" />' +
        '<div class="quiz-stimulus-bar">' +
        '<span>' +
        (answered
          ? escapeHtml(bird.nameZh + ' · ' + bird.scientific)
          : '提示：體長約 ' + bird.lengthCm + ' cm · ' + escapeHtml(bird.family)) +
        '</span>' +
        '<button type="button" id="quiz-call-btn" class="call-btn' +
        (isPlaying ? ' is-playing' : '') +
        '" data-play-call="' +
        escapeHtml(bird.id) +
        '" aria-pressed="' +
        (isPlaying ? 'true' : 'false') +
        '">' +
        '<span class="wave-bars" aria-hidden="true"><span></span><span></span><span></span></span>' +
        '<span class="call-btn-label">' +
        (isPlaying ? '停止鳥語音' : '聽鳴聲提示') +
        '</span>' +
        '</button>' +
        '</div>';
    }

    var optionsHtml = currentQ.options
      .map(function (opt) {
        var cls = 'quiz-option-btn';
        if (answered) {
          if (opt.value === currentQ.correctValue) {
            cls += ' is-correct';
          } else if (opt.value === qState.selectedAnswer) {
            cls += ' is-wrong';
          }
        }
        return (
          '<button type="button" class="' +
          cls +
          '" data-quiz-answer="' +
          escapeHtml(opt.value) +
          '"' +
          (answered ? ' disabled' : '') +
          '>' +
          '<span class="quiz-option-main">' +
          escapeHtml(opt.main) +
          '</span>' +
          '<span class="quiz-option-sub">' +
          escapeHtml(opt.sub) +
          '</span>' +
          '</button>'
        );
      })
      .join('');

    var feedbackHtml = '';
    if (answered) {
      feedbackHtml =
        '<div class="quiz-feedback">' +
        '<div class="quiz-feedback-head">' +
        '<span class="quiz-feedback-verdict ' +
        (isCorrect ? 'is-correct' : 'is-wrong') +
        '">' +
        (isCorrect ? '✓ 回答正確' : '✕ 回答不正確') +
        '</span>' +
        '<button type="button" class="btn-link" data-open-bird="' +
        escapeHtml(bird.id) +
        '">查看 ' +
        escapeHtml(bird.nameZh) +
        ' 標本詳情</button>' +
        '</div>' +
        '<p class="quiz-feedback-fact">' +
        escapeHtml(currentQ.fact) +
        '</p>' +
        '<div class="quiz-feedback-actions">' +
        '<span class="tabular-nums" style="font-size:0.8125rem;color:var(--ink-muted)">目前累積 ' +
        qState.score +
        ' 分</span>' +
        '<button type="button" id="quiz-next-btn" class="btn btn-primary">' +
        (qState.currentIndex + 1 >= total ? '查看測驗成績' : '下一題') +
        '</button>' +
        '</div>' +
        '</div>';
    }

    els.quizStage.innerHTML =
      '<div class="quiz-card">' +
      '<div class="quiz-stimulus">' +
      stimulusHtml +
      '</div>' +
      '<div class="quiz-question-col">' +
      '<p class="quiz-meta-line">' +
      '<span class="tabular-nums">題號 ' +
      (qState.currentIndex + 1) +
      ' / ' +
      total +
      '</span>' +
      '<span aria-hidden="true">·</span>' +
      '<span>' +
      escapeHtml(currentQ.typeLabel) +
      '</span>' +
      '<span aria-hidden="true">·</span>' +
      '<span>' +
      escapeHtml(bird.continentLabel) +
      '</span>' +
      '</p>' +
      '<h3 class="quiz-question-title">' +
      escapeHtml(currentQ.prompt) +
      '</h3>' +
      '<div class="quiz-options">' +
      optionsHtml +
      '</div>' +
      feedbackHtml +
      '</div>' +
      '</div>';

    attachImageFallbacks(els.quizStage);
  }

  function renderDetailView(bird) {
    var saved = isFavorite(bird.id);
    var playing = state.playingBirdId === bird.id;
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
      escapeHtml(bird.accession + ' · ' + bird.continentLabel + ' · ' + formatCoords(bird.lat, bird.lon)) +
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
      '<div class="detail-audio-box">' +
      '<div class="detail-audio-header">' +
      '<div class="detail-audio-info">' +
      '<p class="detail-audio-label">鳥語音與即時頻譜分析</p>' +
      '<p class="detail-audio-desc">' +
      escapeHtml(bird.call) +
      '</p>' +
      '</div>' +
      '<button type="button" id="detail-call-btn" class="call-btn' +
      (playing ? ' is-playing' : '') +
      '" aria-pressed="' +
      (playing ? 'true' : 'false') +
      '">' +
      '<span class="wave-bars" aria-hidden="true"><span></span><span></span><span></span></span>' +
      '<span class="call-btn-label">' +
      (playing ? '停止鳥語音' : '播放鳥語音') +
      '</span>' +
      '</button>' +
      '</div>' +
      '<div class="detail-spectrum-wrap">' +
      '<div class="detail-spectrum-meta">' +
      '<span id="detail-spectrum-status" class="detail-spectrum-status' +
      (playing ? ' is-active' : '') +
      '">' +
      (playing ? '即時頻譜波動分析中' : '待命中 · 點擊播放鳥語音以觀察頻譜波動') +
      '</span>' +
      '<span id="detail-spectrum-peak" class="tabular-nums">主頻：—</span>' +
      '</div>' +
      '<canvas id="detail-spectrum-canvas" class="detail-spectrum-canvas" aria-label="' +
      escapeHtml(bird.nameZh) +
      ' 鳴聲即時音訊頻譜視覺化畫布"></canvas>' +
      '<div class="detail-spectrum-axis tabular-nums" aria-hidden="true">' +
      '<span>60 Hz</span>' +
      '<span>250 Hz</span>' +
      '<span>1 kHz</span>' +
      '<span>3 kHz</span>' +
      '<span>8 kHz</span>' +
      '</div>' +
      '</div>' +
      '</div>' +
      '<dl class="accession-dl">' +
      '<div class="accession-row"><dt>分類位階</dt><dd>' +
      escapeHtml(bird.order + ' / ' + bird.family) +
      '</dd></div>' +
      '<div class="accession-row"><dt>主要分布區</dt><dd>' +
      escapeHtml(bird.region) +
      '</dd></div>' +
      '<div class="accession-row"><dt>地理座標</dt><dd class="tabular-nums">' +
      escapeHtml(formatCoords(bird.lat, bird.lon)) +
      '</dd></div>' +
      '<div class="accession-row"><dt>生態棲地</dt><dd>' +
      escapeHtml(bird.habitat) +
      '</dd></div>' +
      '<div class="accession-row"><dt>遷徙類型</dt><dd>' +
      escapeHtml(bird.migrationType) +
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

    var detailCallBtn = document.getElementById('detail-call-btn');
    if (detailCallBtn) {
      detailCallBtn.addEventListener('click', function () {
        toggleBirdCall(bird.id);
      });
    }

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

    if (!playing) {
      for (var r = 0; r < SPECTRUM_BAR_COUNT; r++) {
        spectrumState.barValues[r] = 0;
        spectrumState.peakValues[r] = 0;
      }
    }

    startDetailSpectrumLoop();
  }

  function stopDetailSpectrumLoop() {
    if (spectrumState.rafId !== null) {
      window.cancelAnimationFrame(spectrumState.rafId);
      spectrumState.rafId = null;
    }
  }

  function renderDetailSpectrumFrame(now) {
    var canvas = document.getElementById('detail-spectrum-canvas');
    if (!canvas || !state.activeBirdId) {
      stopDetailSpectrumLoop();
      return;
    }

    var prefersReducedMotion =
      window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion && now - spectrumState.lastDrawAt < 95) {
      spectrumState.rafId = window.requestAnimationFrame(renderDetailSpectrumFrame);
      return;
    }
    spectrumState.lastDrawAt = now;

    var rect = canvas.getBoundingClientRect();
    var width = Math.max(240, Math.round(rect.width || 480));
    var height = Math.max(72, Math.round(rect.height || 96));
    var dpr = Math.min(window.devicePixelRatio || 1, 2);

    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }

    var ctx2d = canvas.getContext('2d');
    if (!ctx2d) {
      stopDetailSpectrumLoop();
      return;
    }

    ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx2d.clearRect(0, 0, width, height);

    var isPlaying = Boolean(state.activeBirdId && state.playingBirdId === state.activeBirdId);
    var statusEl = document.getElementById('detail-spectrum-status');
    var peakEl = document.getElementById('detail-spectrum-peak');

    var hasAudioData = false;
    var analyserInfo = AUDIO && AUDIO.getCallAnalyserInfo ? AUDIO.getCallAnalyserInfo() : null;
    if (isPlaying && AUDIO && AUDIO.getCallFrequencyData && analyserInfo && analyserInfo.ready) {
      if (!spectrumState.freqData || spectrumState.freqData.length !== analyserInfo.binCount) {
        spectrumState.freqData = new Uint8Array(analyserInfo.binCount);
      }
      hasAudioData = AUDIO.getCallFrequencyData(spectrumState.freqData);
    }

    var fMin = 60;
    var fMax = 8000;
    var sampleRate = analyserInfo ? analyserInfo.sampleRate : 48000;
    var fftSize = analyserInfo ? analyserInfo.fftSize : 1024;
    var binHz = sampleRate / fftSize;

    var peakBinIdx = 0;
    var peakBinVal = 0;
    var maxBarEnergy = 0;

    if (hasAudioData) {
      for (var k = 1; k < spectrumState.freqData.length; k++) {
        if (spectrumState.freqData[k] > peakBinVal) {
          peakBinVal = spectrumState.freqData[k];
          peakBinIdx = k;
        }
      }
    }

    for (var i = 0; i < SPECTRUM_BAR_COUNT; i++) {
      var target = 0;
      if (hasAudioData) {
        var fracStart = i / SPECTRUM_BAR_COUNT;
        var fracEnd = (i + 1) / SPECTRUM_BAR_COUNT;
        var freqStart = fMin * Math.pow(fMax / fMin, fracStart);
        var freqEnd = fMin * Math.pow(fMax / fMin, fracEnd);

        var binStart = Math.max(1, Math.floor(freqStart / binHz));
        var binEnd = Math.min(spectrumState.freqData.length - 1, Math.ceil(freqEnd / binHz));
        if (binEnd < binStart) binEnd = binStart;

        var sum = 0;
        var count = 0;
        for (var b = binStart; b <= binEnd; b++) {
          sum += spectrumState.freqData[b];
          count++;
        }
        target = count > 0 ? sum / (count * 255) : 0;
      }

      if (target >= spectrumState.barValues[i]) {
        spectrumState.barValues[i] = spectrumState.barValues[i] * 0.25 + target * 0.75;
      } else {
        spectrumState.barValues[i] *= isPlaying ? 0.82 : 0.78;
      }

      if (spectrumState.barValues[i] >= spectrumState.peakValues[i]) {
        spectrumState.peakValues[i] = spectrumState.barValues[i];
      } else {
        spectrumState.peakValues[i] = Math.max(0, spectrumState.peakValues[i] - 0.011);
      }

      if (spectrumState.barValues[i] > maxBarEnergy || spectrumState.peakValues[i] > maxBarEnergy) {
        maxBarEnergy = Math.max(spectrumState.barValues[i], spectrumState.peakValues[i]);
      }
    }

    if (statusEl) {
      statusEl.classList.toggle('is-active', isPlaying);
      statusEl.textContent = isPlaying
        ? '即時頻譜波動分析中'
        : '待命中 · 點擊播放鳥語音以觀察頻譜波動';
    }

    if (peakEl) {
      if (isPlaying && peakBinVal > 22) {
        var domHz = Math.round(peakBinIdx * binHz);
        peakEl.textContent = '主頻：' + domHz.toLocaleString('en-US') + ' Hz';
      } else {
        peakEl.textContent = '主頻：—';
      }
    }

    // Draw subtle horizontal archival reference grid
    var padTop = 8;
    var padBottom = 4;
    var plotHeight = height - padTop - padBottom;

    ctx2d.strokeStyle = 'rgba(28, 25, 23, 0.07)';
    ctx2d.lineWidth = 1;
    [0.25, 0.5, 0.75].forEach(function (ratio) {
      var gy = Math.round(padTop + plotHeight * ratio) + 0.5;
      ctx2d.beginPath();
      ctx2d.moveTo(0, gy);
      ctx2d.lineTo(width, gy);
      ctx2d.stroke();
    });

    ctx2d.strokeStyle = 'rgba(28, 25, 23, 0.14)';
    ctx2d.beginPath();
    ctx2d.moveTo(0, height - padBottom + 0.5);
    ctx2d.lineTo(width, height - padBottom + 0.5);
    ctx2d.stroke();

    var gap = 3;
    var barW = Math.max(2, (width - gap * (SPECTRUM_BAR_COUNT - 1)) / SPECTRUM_BAR_COUNT);

    for (var j = 0; j < SPECTRUM_BAR_COUNT; j++) {
      var val = spectrumState.barValues[j];
      var peak = spectrumState.peakValues[j];
      var x = j * (barW + gap);
      var barH = Math.max(2, val * plotHeight);
      var y = height - padBottom - barH;

      if (val < 0.015) {
        ctx2d.fillStyle = 'rgba(28, 25, 23, 0.14)';
      } else if (val > 0.68) {
        ctx2d.fillStyle = '#9a3412';
      } else {
        ctx2d.fillStyle = '#14532d';
      }

      var radius = Math.min(2, barW / 2, barH / 2);
      ctx2d.beginPath();
      if (typeof ctx2d.roundRect === 'function') {
        ctx2d.roundRect(x, y, barW, barH, [radius, radius, 0, 0]);
      } else {
        ctx2d.rect(x, y, barW, barH);
      }
      ctx2d.fill();

      if (peak > 0.04) {
        var capY = Math.max(padTop, height - padBottom - peak * plotHeight - 2);
        ctx2d.fillStyle = '#9a3412';
        ctx2d.fillRect(x, capY, barW, 2);
      }
    }

    if (isPlaying || maxBarEnergy > 0.004) {
      spectrumState.rafId = window.requestAnimationFrame(renderDetailSpectrumFrame);
    } else {
      spectrumState.rafId = null;
    }
  }

  function startDetailSpectrumLoop() {
    stopDetailSpectrumLoop();
    spectrumState.rafId = window.requestAnimationFrame(renderDetailSpectrumFrame);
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

    stopDetailSpectrumLoop();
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
    } else if (hash === '#/quiz') {
      updateActiveNav('quiz');
      scrollToSection('quiz-section');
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
    state.migration = 'all';
    state.status = 'all';
    state.sort = 'accession';
    state.favoritesOnly = false;

    els.searchInput.value = '';
    els.habitatFilter.value = 'all';
    els.migrationFilter.value = 'all';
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

    els.migrationFilter.addEventListener('change', function () {
      state.migration = els.migrationFilter.value;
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
      var callBtn = e.target.closest('[data-play-call]');
      if (callBtn) {
        e.stopPropagation();
        toggleBirdCall(callBtn.getAttribute('data-play-call'));
        return;
      }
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

    els.viewGridBtn.addEventListener('click', function () {
      setViewMode('grid');
    });

    els.viewMapBtn.addEventListener('click', function () {
      setViewMode('map');
    });

    els.mapHotspotsLayer.addEventListener('click', function (e) {
      var marker = e.target.closest('[data-map-bird]');
      if (!marker) return;
      state.selectedMapBirdId = marker.getAttribute('data-map-bird');
      renderMapHotspots(getFilteredBirds());
    });

    els.mapHotspotsLayer.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') {
        var marker = e.target.closest('[data-map-bird]');
        if (!marker) return;
        e.preventDefault();
        state.selectedMapBirdId = marker.getAttribute('data-map-bird');
        renderMapHotspots(getFilteredBirds());
      }
    });

    els.mapInspector.addEventListener('click', function (e) {
      var callBtn = e.target.closest('[data-play-call]');
      if (callBtn) {
        toggleBirdCall(callBtn.getAttribute('data-play-call'));
        return;
      }
      var saveBtn = e.target.closest('[data-toggle-save]');
      if (saveBtn) {
        toggleFavorite(saveBtn.getAttribute('data-toggle-save'));
        return;
      }
      var openBtn = e.target.closest('[data-open-bird]');
      if (openBtn) {
        navigateToBird(openBtn.getAttribute('data-open-bird'));
      }
    });

    els.ambientToggleBtn.addEventListener('click', function () {
      if (!AUDIO) return;
      if (state.ambientEnabled) {
        AUDIO.stopAmbient();
        state.ambientEnabled = false;
        els.ambientToggleBtn.setAttribute('aria-pressed', 'false');
        els.ambientToggleLabel.textContent = '背景音：關閉';
      } else {
        AUDIO.setAmbientVolume(Number(els.ambientVolume.value) / 100);
        AUDIO.startAmbient(state.ambientScene);
        state.ambientEnabled = true;
        els.ambientToggleBtn.setAttribute('aria-pressed', 'true');
        els.ambientToggleLabel.textContent = '背景音：開啟';
      }
    });

    els.ambientSceneSelect.addEventListener('change', function () {
      state.ambientScene = els.ambientSceneSelect.value;
      if (AUDIO && state.ambientEnabled) {
        AUDIO.startAmbient(state.ambientScene);
      }
    });

    els.ambientVolume.addEventListener('input', function () {
      if (AUDIO) {
        AUDIO.setAmbientVolume(Number(els.ambientVolume.value) / 100);
      }
    });

    els.stopCallBtn.addEventListener('click', function () {
      if (AUDIO) {
        AUDIO.stopBirdCall();
      }
      state.playingBirdId = null;
      syncCallUI();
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

    els.quizModeTabs.addEventListener('click', function (e) {
      var tab = e.target.closest('[data-quiz-mode]');
      if (!tab) return;
      startNewQuiz(tab.getAttribute('data-quiz-mode'));
    });

    els.quizRestartBtn.addEventListener('click', function () {
      startNewQuiz(state.quiz.mode);
    });

    els.quizStage.addEventListener('click', function (e) {
      var playBtn = e.target.closest('[data-play-call]');
      if (playBtn) {
        toggleBirdCall(playBtn.getAttribute('data-play-call'));
        return;
      }

      var openBtn = e.target.closest('[data-open-bird]');
      if (openBtn) {
        navigateToBird(openBtn.getAttribute('data-open-bird'));
        return;
      }

      var ansBtn = e.target.closest('[data-quiz-answer]');
      if (ansBtn && state.quiz.selectedAnswer === null) {
        var val = ansBtn.getAttribute('data-quiz-answer');
        var q = state.quiz.questions[state.quiz.currentIndex];
        state.quiz.selectedAnswer = val;
        var correct = val === q.correctValue;
        if (correct) {
          state.quiz.score += 1;
        }
        state.quiz.history.push({
          bird: q.bird,
          isCorrect: correct
        });
        if (state.quiz.currentIndex + 1 >= state.quiz.questions.length) {
          saveQuizBest(state.quiz.score);
        }
        renderQuiz();
        return;
      }

      var nextBtn = e.target.closest('#quiz-next-btn');
      if (nextBtn) {
        if (AUDIO) {
          AUDIO.stopBirdCall();
          state.playingBirdId = null;
          updateNowPlayingUI();
        }
        state.quiz.currentIndex += 1;
        state.quiz.selectedAnswer = null;
        if (state.quiz.currentIndex >= state.quiz.questions.length) {
          saveQuizBest(state.quiz.score);
        }
        renderQuiz();
        return;
      }

      var againBtn = e.target.closest('#quiz-play-again-btn');
      if (againBtn) {
        startNewQuiz(state.quiz.mode);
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
    window.addEventListener('resize', function () {
      if (state.activeBirdId && spectrumState.rafId === null) {
        startDetailSpectrumLoop();
      }
    });
  }

  function init() {
    els = {
      catalogView: document.getElementById('catalog-view'),
      detailView: document.getElementById('detail-view'),
      detailContent: document.getElementById('detail-content'),
      continentTabs: document.getElementById('continent-tabs'),
      searchInput: document.getElementById('search-input'),
      habitatFilter: document.getElementById('habitat-filter'),
      migrationFilter: document.getElementById('migration-filter'),
      statusFilter: document.getElementById('status-filter'),
      sortSelect: document.getElementById('sort-select'),
      favoritesOnlyBtn: document.getElementById('favorites-only-btn'),
      resetFiltersBtn: document.getElementById('reset-filters-btn'),
      emptyResetBtn: document.getElementById('empty-reset-btn'),
      resultsCount: document.getElementById('results-count'),
      birdsGrid: document.getElementById('birds-grid'),
      atlasMapView: document.getElementById('atlas-map-view'),
      mapHotspotsLayer: document.getElementById('map-hotspots-layer'),
      mapInspector: document.getElementById('map-inspector'),
      mapCoordReadout: document.getElementById('map-coord-readout'),
      viewGridBtn: document.getElementById('view-grid-btn'),
      viewMapBtn: document.getElementById('view-map-btn'),
      ambientToggleBtn: document.getElementById('ambient-toggle-btn'),
      ambientToggleLabel: document.getElementById('ambient-toggle-label'),
      ambientSceneSelect: document.getElementById('ambient-scene-select'),
      ambientVolume: document.getElementById('ambient-volume'),
      nowPlayingBar: document.getElementById('now-playing-bar'),
      nowPlayingText: document.getElementById('now-playing-text'),
      stopCallBtn: document.getElementById('stop-call-btn'),
      emptyState: document.getElementById('empty-state'),
      habitatsGrid: document.getElementById('habitats-grid'),
      wingspanChart: document.getElementById('wingspan-chart'),
      notebookList: document.getElementById('notebook-list'),
      quizModeTabs: document.getElementById('quiz-mode-tabs'),
      quizProgressText: document.getElementById('quiz-progress-text'),
      quizBestText: document.getElementById('quiz-best-text'),
      quizRestartBtn: document.getElementById('quiz-restart-btn'),
      quizStage: document.getElementById('quiz-stage'),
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
    startNewQuiz('mixed');
    bindEvents();
    handleRouteChange();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
