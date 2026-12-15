(function () {
  'use strict';

  var DATA = window.AVIAN_ATLAS_DATA;
  var AUDIO = window.AVIAN_AUDIO;
  var STORAGE_FAVORITES_KEY = 'world_birds_atlas_favorites_v1';
  var STORAGE_NOTES_KEY = 'world_birds_atlas_notes_v1';
  var STORAGE_QUIZ_BEST_KEY = 'world_birds_atlas_quiz_best_v1';
  var STORAGE_FIELD_GALLERY_KEY = 'world_birds_atlas_field_gallery_v1';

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
    field: {
      birdId: DATA.birds[0].id,
      habitat: DATA.birds[0].habitat,
      timeOfDay: 'dawn',
      weather: 'clear',
      trust: 55,
      lastFedFoodId: null,
      feedingSuccessAt: 0,
      foodDrop: null,
      logMessage: '',
      gallery: loadJsonStorage(STORAGE_FIELD_GALLERY_KEY, []),
      rafId: null,
      imageCache: {},
      lastDrawAt: 0,
      posX: 0.5,
      posY: (DATA.birds[0].appearance && DATA.birds[0].appearance.baseY) || 0.5,
      targetX: 0.5,
      targetY: (DATA.birds[0].appearance && DATA.birds[0].appearance.baseY) || 0.5,
      facing: 1,
      mouseFollow: true,
      isDragging: false,
      dragMoved: false,
      dragStartPxX: 0,
      dragStartPxY: 0,
      pointerInside: false,
      pointerX: 0.5,
      pointerY: 0.5,
      lastPointerX: 0.5,
      lastPointerY: 0.5,
      lastPointerSpeed: 0,
      manualMoveUntil: 0,
      displayUntil: 0,
      wingPhase: 0,
      walkPhase: 0,
      lastPhysicsAt: 0,
      hoveringBird: false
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
    if (els.fieldCallBtn) {
      var fPlaying = state.playingBirdId === state.field.birdId;
      els.fieldCallBtn.classList.toggle('is-playing', fPlaying);
      els.fieldCallBtn.setAttribute('aria-pressed', fPlaying ? 'true' : 'false');
      var fLabel = els.fieldCallBtn.querySelector('.call-btn-label');
      if (fLabel) {
        fLabel.textContent = fPlaying ? '停止鳥語音' : '播放鳥語音';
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
      '<div style="display:flex;flex-wrap:wrap;gap:0.5rem;align-items:center">' +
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
      '<button type="button" id="detail-open-field-btn" class="btn btn-outline">' +
      '前往棲地餵食與攝影' +
      '</button>' +
      '</div>' +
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

    var detailOpenFieldBtn = document.getElementById('detail-open-field-btn');
    if (detailOpenFieldBtn) {
      detailOpenFieldBtn.addEventListener('click', function () {
        window.location.hash = '#/field/' + bird.id;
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

  /* ========================================================================
     Field Feeding & Wildlife Photography Studio
     ======================================================================== */

  function saveFieldGallery() {
    try {
      window.localStorage.setItem(
        STORAGE_FIELD_GALLERY_KEY,
        JSON.stringify(state.field.gallery)
      );
    } catch (e) {
      // If storage quota is tight, trim oldest captured snapshot and retry once
      if (state.field.gallery.length > 1) {
        state.field.gallery.pop();
        try {
          window.localStorage.setItem(
            STORAGE_FIELD_GALLERY_KEY,
            JSON.stringify(state.field.gallery)
          );
        } catch (err) {
          // Ignore unrecoverable storage error
        }
      }
    }
  }

  function getTimeLabel(timeId) {
    var list = DATA.environmentOptions.timesOfDay;
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === timeId) return list[i].label;
    }
    return timeId;
  }

  function getWeatherLabel(weatherId) {
    var list = DATA.environmentOptions.weathers;
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === weatherId) return list[i].label;
    }
    return weatherId;
  }

  function getFeedItemById(feedId) {
    var list = DATA.feedItems;
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === feedId) return list[i];
    }
    return null;
  }

  function evaluateFieldEcology(bird, habitat, timeOfDay, weather) {
    var eco = bird.ecology || {
      activityPeriod: 'diurnal',
      activityLabel: '日行性',
      preferredWeather: ['clear'],
      preferredFoods: ['insects'],
      feedingTip: ''
    };

    var habitatMatch = bird.habitat === habitat;
    var habitatScore = habitatMatch ? 45 : 8;

    var timeScore = 15;
    if (eco.activityPeriod === 'diurnal') {
      if (timeOfDay === 'noon') timeScore = 35;
      else if (timeOfDay === 'dawn' || timeOfDay === 'dusk') timeScore = 28;
      else timeScore = 4;
    } else if (eco.activityPeriod === 'crepuscular') {
      if (timeOfDay === 'dawn' || timeOfDay === 'dusk') timeScore = 35;
      else if (timeOfDay === 'noon') timeScore = 20;
      else timeScore = 10;
    } else if (eco.activityPeriod === 'nocturnal') {
      if (timeOfDay === 'night') timeScore = 35;
      else if (timeOfDay === 'dusk') timeScore = 28;
      else if (timeOfDay === 'dawn') timeScore = 15;
      else timeScore = 2;
    }

    var weatherPreferred = eco.preferredWeather.indexOf(weather) !== -1;
    var weatherScore = weatherPreferred ? 20 : 8;
    if (!weatherPreferred && weather === 'snow' && bird.habitat === '森林與雨林') {
      weatherScore = 0;
    }

    var envScore = Math.min(100, habitatScore + timeScore + weatherScore);
    var recentlyFed =
      state.field.feedingSuccessAt > 0 && Date.now() - state.field.feedingSuccessAt < 7500;

    var mood = 'cautious';
    var moodLabel = '遠處觀望中';
    var tone = 'cautious';
    var distanceLabel = '中距離試探取景';

    if (recentlyFed && envScore >= 55) {
      mood = 'feeding';
      moodLabel = '安心靠近覓食中';
      tone = 'ideal';
      distanceLabel = '近距離黃金生態瞬間';
    } else if (envScore >= 76) {
      mood = 'present';
      moodLabel = '適應現身活動';
      tone = 'ideal';
      distanceLabel = state.field.trust >= 70 ? '近距離清晰構圖' : '中近距離自然取景';
    } else if (envScore >= 46) {
      mood = 'cautious';
      moodLabel = '保持警戒觀望';
      tone = 'cautious';
      distanceLabel = '中遠距離觀望';
    } else {
      mood = 'hidden';
      moodLabel = '環境不適・隱蔽躲藏';
      tone = 'hidden';
      distanceLabel = '遠距模糊剪影';
    }

    var exposure = 'ISO 200 · 1/1000s · f/4.0';
    if (timeOfDay === 'dawn' || timeOfDay === 'dusk') {
      exposure = weather === 'mist' || weather === 'rain' ? 'ISO 800 · 1/400s · f/2.8' : 'ISO 400 · 1/640s · f/3.5';
    } else if (timeOfDay === 'night') {
      exposure = 'ISO 3200 · 1/125s · f/2.0';
    } else if (weather === 'rain' || weather === 'mist') {
      exposure = 'ISO 500 · 1/500s · f/4.0';
    }

    return {
      habitatMatch: habitatMatch,
      timeScore: timeScore,
      weatherPreferred: weatherPreferred,
      envScore: envScore,
      mood: mood,
      moodLabel: moodLabel,
      tone: tone,
      distanceLabel: distanceLabel,
      exposure: exposure
    };
  }

  function buildEnvGuidanceMessage(bird, evalRes) {
    if (!evalRes.habitatMatch) {
      return (
        '棲地不符：' +
        bird.nameZh +
        '原生棲息於「' +
        bird.habitat +
        '」，在「' +
        state.field.habitat +
        '」顯得相當緊繃。'
      );
    }
    if (evalRes.timeScore < 15) {
      return (
        '作息時段不合：' +
        bird.nameZh +
        '屬於' +
        bird.ecology.activityLabel +
        '鳥類，目前為' +
        getTimeLabel(state.field.timeOfDay) +
        '，牠多半處於休息或隱蔽狀態。'
      );
    }
    if (!evalRes.weatherPreferred) {
      return (
        '天候影響活動：目前「' +
        getWeatherLabel(state.field.weather) +
        '」並非' +
        bird.nameZh +
        '最偏好的氣候，不妨切換天候或先投餵合適食物試試。'
      );
    }
    return (
      '環境條件理想：' +
      bird.nameZh +
      '已在「' +
      state.field.habitat +
      '」自在現身，可依其食性投餵並按下快門。'
    );
  }

  function getCachedBirdImage(bird) {
    if (!bird) return null;
    if (state.field.imageCache[bird.id]) {
      return state.field.imageCache[bird.id];
    }
    var img = new Image();
    if (bird.image.indexOf('http') === 0) {
      img.crossOrigin = 'anonymous';
    }
    img.src = bird.image;
    state.field.imageCache[bird.id] = img;
    return img;
  }

  function clampNumber(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  function getBirdBaseY(bird) {
    return bird && bird.appearance && typeof bird.appearance.baseY === 'number'
      ? bird.appearance.baseY
      : 0.54;
  }

  function isGroundedBird(bird) {
    var loco = bird && bird.appearance ? bird.appearance.locomotion : 'fly';
    return loco === 'wade_walk' || loco === 'waddle';
  }

  function selectFieldBird(birdId, matchNative) {
    var bird = getBirdById(birdId) || DATA.birds[0];
    if (!bird) return;
    state.field.birdId = bird.id;
    if (matchNative) {
      state.field.habitat = bird.habitat;
    }
    state.field.feedingSuccessAt = 0;
    state.field.foodDrop = null;
    state.field.lastFedFoodId = null;
    state.field.trust = 50;
    state.field.posX = 0.5;
    state.field.posY = getBirdBaseY(bird);
    state.field.targetX = 0.5;
    state.field.targetY = state.field.posY;
    state.field.facing = 1;
    state.field.isDragging = false;
    state.field.hoveringBird = false;
    state.field.manualMoveUntil = 0;
    state.field.displayUntil = 0;

    var evalRes = evaluateFieldEcology(
      bird,
      state.field.habitat,
      state.field.timeOfDay,
      state.field.weather
    );
    state.field.logMessage = buildEnvGuidanceMessage(bird, evalRes);
    getCachedBirdImage(bird);
    renderFieldStudioControls();
    syncCallUI();
  }

  function matchNativeEnvironment() {
    var bird = getBirdById(state.field.birdId) || DATA.birds[0];
    if (!bird) return;
    state.field.habitat = bird.habitat;
    if (bird.ecology.activityPeriod === 'nocturnal') {
      state.field.timeOfDay = 'night';
    } else if (bird.ecology.activityPeriod === 'crepuscular') {
      state.field.timeOfDay = 'dawn';
    } else {
      state.field.timeOfDay = 'noon';
    }
    state.field.weather = bird.ecology.preferredWeather[0] || 'clear';
    state.field.trust = Math.max(state.field.trust, 62);
    state.field.displayUntil = Date.now() + 2600;
    state.field.logMessage =
      '已為「' +
      bird.nameZh +
      '」調整至最契合的原生棲地（' +
      state.field.habitat +
      '・' +
      getTimeLabel(state.field.timeOfDay) +
      '・' +
      getWeatherLabel(state.field.weather) +
      '），現在牠正在' +
      (bird.appearance ? bird.appearance.habitAction : '自在活動') +
      '！';
    renderFieldStudioControls();
  }

  function feedFieldBird(foodId) {
    var bird = getBirdById(state.field.birdId);
    var feedItem = getFeedItemById(foodId);
    if (!bird || !feedItem) return;

    state.field.lastFedFoodId = foodId;
    var evalRes = evaluateFieldEcology(
      bird,
      state.field.habitat,
      state.field.timeOfDay,
      state.field.weather
    );
    var foodFits = bird.ecology.preferredFoods.indexOf(foodId) !== -1;
    var dropX = clampNumber(
      state.field.posX + state.field.facing * 0.14,
      0.26,
      0.74
    );

    if (!foodFits) {
      state.field.feedingSuccessAt = 0;
      state.field.trust = Math.max(10, state.field.trust - 8);
      state.field.foodDrop = {
        foodId: foodId,
        label: feedItem.label,
        droppedAt: Date.now(),
        x: dropX,
        accepted: false
      };
      state.field.logMessage =
        '食性不符：' +
        bird.nameZh +
        '主要攝食「' +
        bird.diet +
        '」，對「' +
        feedItem.label +
        '」沒有興趣。';
      if (AUDIO && AUDIO.playFeedSound) AUDIO.playFeedSound(false);
    } else if (!evalRes.habitatMatch || evalRes.envScore < 48) {
      state.field.feedingSuccessAt = 0;
      state.field.trust = Math.max(15, state.field.trust - 3);
      state.field.foodDrop = {
        foodId: foodId,
        label: feedItem.label,
        droppedAt: Date.now(),
        x: dropX,
        accepted: false
      };
      state.field.logMessage =
        '食物正確但環境不適：「' +
        feedItem.label +
        '」雖符合食性，但' +
        (!evalRes.habitatMatch
          ? '此棲地並非牠的自然家園'
          : '目前的時間或天候讓牠保持警戒不敢靠近') +
        '。';
      if (AUDIO && AUDIO.playFeedSound) AUDIO.playFeedSound(false);
    } else {
      var isPrimary = bird.ecology.preferredFoods[0] === foodId;
      state.field.trust = Math.min(100, state.field.trust + (isPrimary ? 22 : 14));
      state.field.feedingSuccessAt = Date.now();
      state.field.displayUntil = Date.now() + 5500;
      state.field.foodDrop = {
        foodId: foodId,
        label: feedItem.label,
        droppedAt: Date.now(),
        x: dropX,
        accepted: true
      };
      state.field.targetX = clampNumber(dropX - state.field.facing * 0.06, 0.14, 0.86);
      state.field.targetY = isGroundedBird(bird)
        ? clampNumber(getBirdBaseY(bird), 0.64, 0.78)
        : 0.68;
      state.field.logMessage =
        '投餵成功：' +
        bird.nameZh +
        '欣然靠近享用「' +
        feedItem.label +
        '」' +
        (isPrimary ? '（核心主食，親近度大幅提升）' : '（接受食源，緩步接近中）') +
        '，快把握機會按下拍攝！';
      if (AUDIO && AUDIO.playFeedSound) AUDIO.playFeedSound(true);
    }

    renderFieldStudioControls();
  }

  function triggerFieldHabitAction() {
    var bird = getBirdById(state.field.birdId);
    if (!bird) return;
    var app = bird.appearance || {};
    var loco = app.locomotion || 'fly';
    state.field.displayUntil = Date.now() + 5000;
    state.field.manualMoveUntil = Date.now() + 2600;
    if (loco === 'fly' || loco === 'soar') {
      state.field.targetX = clampNumber(
        state.field.posX + state.field.facing * 0.14,
        0.18,
        0.82
      );
      state.field.targetY = clampNumber(getBirdBaseY(bird) - 0.1, 0.2, 0.56);
    } else {
      state.field.targetX = clampNumber(
        state.field.posX + state.field.facing * 0.12,
        0.18,
        0.82
      );
      state.field.targetY = clampNumber(getBirdBaseY(bird), 0.62, 0.78);
    }
    state.field.logMessage =
      '習性觀察：「' +
      bird.nameZh +
      '」正在' +
      (app.habitAction || '展現獨特的生態姿態') +
      '！';
    updateFieldStatusBar();
  }

  function syncFieldFollowButton() {
    if (!els.fieldFollowToggleBtn) return;
    els.fieldFollowToggleBtn.setAttribute(
      'aria-pressed',
      state.field.mouseFollow ? 'true' : 'false'
    );
    els.fieldFollowToggleBtn.textContent = state.field.mouseFollow
      ? '滑鼠跟隨：開啟'
      : '滑鼠跟隨：關閉';
  }

  function renderFieldStudioControls() {
    if (!els.fieldBirdSelect) return;

    var bird = getBirdById(state.field.birdId) || DATA.birds[0];
    if (!bird) return;

    if (els.fieldBirdSelect.options.length !== DATA.birds.length) {
      els.fieldBirdSelect.innerHTML = DATA.birds
        .map(function (b) {
          return (
            '<option value="' +
            escapeHtml(b.id) +
            '">' +
            escapeHtml(b.nameZh + ' · ' + b.continentLabel + '（' + b.habitat + '）') +
            '</option>'
          );
        })
        .join('');
    }
    els.fieldBirdSelect.value = bird.id;
    els.fieldHabitatSelect.value = state.field.habitat;

    els.fieldBirdMeta.textContent =
      bird.continentLabel +
      ' · 原生棲地：' +
      bird.habitat +
      ' · ' +
      bird.ecology.activityLabel +
      ' · ' +
      bird.migrationType;
    els.fieldBirdTip.textContent = bird.ecology.feedingTip;

    els.fieldTimeGroup.innerHTML = DATA.environmentOptions.timesOfDay
      .map(function (t) {
        var active = state.field.timeOfDay === t.id;
        return (
          '<button type="button" class="env-seg-btn' +
          (active ? ' is-active' : '') +
          '" data-field-time="' +
          escapeHtml(t.id) +
          '" aria-pressed="' +
          (active ? 'true' : 'false') +
          '">' +
          escapeHtml(t.label) +
          '</button>'
        );
      })
      .join('');

    els.fieldWeatherGroup.innerHTML = DATA.environmentOptions.weathers
      .map(function (w) {
        var active = state.field.weather === w.id;
        return (
          '<button type="button" class="env-seg-btn' +
          (active ? ' is-active' : '') +
          '" data-field-weather="' +
          escapeHtml(w.id) +
          '" aria-pressed="' +
          (active ? 'true' : 'false') +
          '">' +
          escapeHtml(w.label) +
          '</button>'
        );
      })
      .join('');

    els.fieldFeedGrid.innerHTML = DATA.feedItems
      .map(function (f) {
        var isLast = state.field.lastFedFoodId === f.id;
        return (
          '<button type="button" class="feed-btn' +
          (isLast ? ' is-last-fed' : '') +
          '" data-feed-food="' +
          escapeHtml(f.id) +
          '" title="' +
          escapeHtml(f.desc) +
          '">' +
          '<span class="feed-btn-title">' +
          escapeHtml(f.label) +
          '</span>' +
          '<span class="feed-btn-sub">' +
          escapeHtml(f.en) +
          '</span>' +
          '</button>'
        );
      })
      .join('');

    updateFieldStatusBar();
  }

  function updateFieldStatusBar() {
    var bird = getBirdById(state.field.birdId);
    if (!bird || !els.fieldBehaviorStatus) return;

    var evalRes = evaluateFieldEcology(
      bird,
      state.field.habitat,
      state.field.timeOfDay,
      state.field.weather
    );

    els.fieldBehaviorStatus.textContent = evalRes.moodLabel;
    els.fieldBehaviorStatus.setAttribute('data-tone', evalRes.tone);
    els.fieldEnvSummary.textContent =
      state.field.habitat +
      ' · ' +
      getTimeLabel(state.field.timeOfDay) +
      ' · ' +
      getWeatherLabel(state.field.weather);
    els.fieldPhotoRating.textContent = '構圖條件：' + evalRes.distanceLabel;
    els.fieldTrustReadout.textContent = '觀察親近度 ' + state.field.trust + '%';

    if (state.field.logMessage) {
      els.fieldObservationLog.textContent = state.field.logMessage;
    }
  }

  function drawHabitatTerrain(ctx2d, width, height, habitat, timeOfDay, tSec) {
    var isNight = timeOfDay === 'night';
    var isDusk = timeOfDay === 'dusk';
    var isDawn = timeOfDay === 'dawn';

    var farColor = isNight ? '#1b2832' : isDusk ? '#4a3d49' : isDawn ? '#647670' : '#6c8276';
    var midColor = isNight ? '#121d24' : isDusk ? '#362e35' : isDawn ? '#3d5649' : '#2d4a3a';
    var nearColor = isNight ? '#0c1418' : isDusk ? '#261e20' : isDawn ? '#22362a' : '#183324';

    if (habitat === '濕地與湖泊') {
      farColor = isNight ? '#1c2b36' : isDusk ? '#554752' : '#738d93';
      midColor = isNight ? '#15242d' : isDusk ? '#3a4c56' : '#4a6e77';
      nearColor = isNight ? '#0e1b22' : isDusk ? '#28363c' : '#29494f';

      // Distant hills
      ctx2d.fillStyle = farColor;
      ctx2d.beginPath();
      ctx2d.moveTo(0, height * 0.62);
      ctx2d.quadraticCurveTo(width * 0.3, height * 0.52, width * 0.65, height * 0.6);
      ctx2d.lineTo(width, height * 0.56);
      ctx2d.lineTo(width, height);
      ctx2d.lineTo(0, height);
      ctx2d.closePath();
      ctx2d.fill();

      // Reflective lake surface
      ctx2d.fillStyle = midColor;
      ctx2d.fillRect(0, height * 0.62, width, height * 0.38);

      // Gentle water ripples
      ctx2d.strokeStyle = isNight ? 'rgba(220,235,245,0.16)' : 'rgba(255,250,238,0.28)';
      ctx2d.lineWidth = 1.2;
      for (var w = 0; w < 6; w++) {
        var ry = height * (0.67 + w * 0.05);
        var rx = ((w * 130 + tSec * 12) % (width + 120)) - 60;
        ctx2d.beginPath();
        ctx2d.moveTo(rx, ry);
        ctx2d.lineTo(rx + 68, ry);
        ctx2d.stroke();
      }

      // Shoreline reeds
      ctx2d.strokeStyle = nearColor;
      ctx2d.lineWidth = 2;
      for (var r = 0; r < 16; r++) {
        var bx = width * 0.04 + r * 14 + (r > 7 ? width * 0.68 : 0);
        var sway = Math.sin(tSec * 1.4 + r) * 4;
        ctx2d.beginPath();
        ctx2d.moveTo(bx, height);
        ctx2d.quadraticCurveTo(bx + sway * 0.5, height * 0.78, bx + sway, height * 0.62 - (r % 3) * 14);
        ctx2d.stroke();
      }
      return;
    }

    if (habitat === '草原與荒漠') {
      farColor = isNight ? '#26231d' : isDusk ? '#7c533c' : '#b79c73';
      midColor = isNight ? '#1b1812' : isDusk ? '#5c3c28' : '#8d734b';
      nearColor = isNight ? '#120f0b' : isDusk ? '#3c2719' : '#5e4c2b';

      // Rolling savanna dunes
      ctx2d.fillStyle = farColor;
      ctx2d.beginPath();
      ctx2d.moveTo(0, height * 0.64);
      ctx2d.quadraticCurveTo(width * 0.35, height * 0.54, width * 0.72, height * 0.62);
      ctx2d.lineTo(width, height * 0.58);
      ctx2d.lineTo(width, height);
      ctx2d.lineTo(0, height);
      ctx2d.closePath();
      ctx2d.fill();

      // Iconic Acacia tree silhouette on left
      ctx2d.fillStyle = nearColor;
      ctx2d.fillRect(width * 0.14, height * 0.44, 7, height * 0.28);
      ctx2d.beginPath();
      ctx2d.ellipse(width * 0.145, height * 0.43, width * 0.11, height * 0.055, 0, 0, Math.PI * 2);
      ctx2d.fill();

      // Foreground grass plains
      ctx2d.fillStyle = midColor;
      ctx2d.fillRect(0, height * 0.68, width, height * 0.32);
      return;
    }

    if (habitat === '高山與岩壁') {
      farColor = isNight ? '#21262d' : isDusk ? '#5e5059' : '#7b848b';
      midColor = isNight ? '#171b21' : isDusk ? '#41383f' : '#535b62';
      nearColor = isNight ? '#0e1115' : isDusk ? '#262125' : '#31363b';

      // Jagged mountain peaks
      ctx2d.fillStyle = farColor;
      ctx2d.beginPath();
      ctx2d.moveTo(0, height * 0.72);
      ctx2d.lineTo(width * 0.18, height * 0.42);
      ctx2d.lineTo(width * 0.36, height * 0.58);
      ctx2d.lineTo(width * 0.58, height * 0.34);
      ctx2d.lineTo(width * 0.82, height * 0.56);
      ctx2d.lineTo(width, height * 0.44);
      ctx2d.lineTo(width, height);
      ctx2d.lineTo(0, height);
      ctx2d.closePath();
      ctx2d.fill();

      // Steep foreground rock ledge
      ctx2d.fillStyle = nearColor;
      ctx2d.beginPath();
      ctx2d.moveTo(0, height * 0.72);
      ctx2d.lineTo(width * 0.32, height * 0.68);
      ctx2d.lineTo(width * 0.48, height * 0.76);
      ctx2d.lineTo(width, height * 0.74);
      ctx2d.lineTo(width, height);
      ctx2d.lineTo(0, height);
      ctx2d.closePath();
      ctx2d.fill();
      return;
    }

    if (habitat === '海洋與海岸') {
      farColor = isNight ? '#142638' : isDusk ? '#3c546e' : '#3d6b8e';
      nearColor = isNight ? '#0b1826' : isDusk ? '#243548' : '#1e4664';

      ctx2d.fillStyle = farColor;
      ctx2d.fillRect(0, height * 0.58, width, height * 0.42);

      // Sea stack rock silhouette
      ctx2d.fillStyle = isNight ? '#0c1218' : '#2f3840';
      ctx2d.beginPath();
      ctx2d.moveTo(width * 0.08, height * 0.62);
      ctx2d.lineTo(width * 0.13, height * 0.38);
      ctx2d.lineTo(width * 0.19, height * 0.42);
      ctx2d.lineTo(width * 0.24, height * 0.62);
      ctx2d.closePath();
      ctx2d.fill();

      // Animated ocean swells
      ctx2d.fillStyle = nearColor;
      ctx2d.beginPath();
      ctx2d.moveTo(0, height * 0.72);
      for (var sx = 0; sx <= width; sx += 24) {
        var sy = height * 0.72 + Math.sin(sx * 0.025 + tSec * 1.8) * 6;
        ctx2d.lineTo(sx, sy);
      }
      ctx2d.lineTo(width, height);
      ctx2d.lineTo(0, height);
      ctx2d.closePath();
      ctx2d.fill();
      return;
    }

    if (habitat === '極地冰原') {
      var iceFar = isNight ? '#2d4152' : isDusk ? '#9fb4c7' : '#d5e4ef';
      var iceMid = isNight ? '#1b2c3b' : isDusk ? '#6b8399' : '#8fb3cc';
      var iceNear = isNight ? '#243849' : isDusk ? '#b8c9d8' : '#eef5fa';

      ctx2d.fillStyle = iceMid;
      ctx2d.fillRect(0, height * 0.6, width, height * 0.4);

      // Tabular icebergs
      ctx2d.fillStyle = iceFar;
      ctx2d.beginPath();
      ctx2d.moveTo(width * 0.08, height * 0.62);
      ctx2d.lineTo(width * 0.14, height * 0.44);
      ctx2d.lineTo(width * 0.3, height * 0.45);
      ctx2d.lineTo(width * 0.35, height * 0.62);
      ctx2d.closePath();
      ctx2d.fill();

      ctx2d.beginPath();
      ctx2d.moveTo(width * 0.66, height * 0.62);
      ctx2d.lineTo(width * 0.72, height * 0.48);
      ctx2d.lineTo(width * 0.88, height * 0.46);
      ctx2d.lineTo(width * 0.94, height * 0.62);
      ctx2d.closePath();
      ctx2d.fill();

      // Pack ice shelf
      ctx2d.fillStyle = iceNear;
      ctx2d.beginPath();
      ctx2d.moveTo(0, height * 0.72);
      ctx2d.lineTo(width * 0.45, height * 0.7);
      ctx2d.lineTo(width * 0.72, height * 0.75);
      ctx2d.lineTo(width, height * 0.71);
      ctx2d.lineTo(width, height);
      ctx2d.lineTo(0, height);
      ctx2d.closePath();
      ctx2d.fill();
      return;
    }

    // Default: 森林與雨林
    ctx2d.fillStyle = farColor;
    ctx2d.beginPath();
    ctx2d.moveTo(0, height * 0.65);
    ctx2d.quadraticCurveTo(width * 0.25, height * 0.48, width * 0.55, height * 0.6);
    ctx2d.quadraticCurveTo(width * 0.82, height * 0.46, width, height * 0.58);
    ctx2d.lineTo(width, height);
    ctx2d.lineTo(0, height);
    ctx2d.closePath();
    ctx2d.fill();

    // Canopy arches
    ctx2d.fillStyle = midColor;
    for (var c = 0; c < 8; c++) {
      ctx2d.beginPath();
      ctx2d.arc((width / 7) * c, height * 0.72, 68 + (c % 2) * 18, Math.PI, 0);
      ctx2d.fill();
    }

    // Foreground forest floor & curved branch perch
    ctx2d.fillStyle = nearColor;
    ctx2d.fillRect(0, height * 0.74, width, height * 0.26);

    ctx2d.strokeStyle = nearColor;
    ctx2d.lineWidth = 8;
    ctx2d.lineCap = 'round';
    ctx2d.beginPath();
    ctx2d.moveTo(0, height * 0.56);
    ctx2d.quadraticCurveTo(width * 0.18, height * 0.6, width * 0.28, height * 0.55);
    ctx2d.stroke();
  }

  function updateFieldBirdPhysics(bird, evalRes, now) {
    var dt = state.field.lastPhysicsAt > 0 ? (now - state.field.lastPhysicsAt) / 1000 : 0.016;
    dt = clampNumber(dt, 0.004, 0.05);
    state.field.lastPhysicsAt = now;

    var app = bird.appearance || {};
    var loco = app.locomotion || 'fly';
    var grounded = loco === 'wade_walk' || loco === 'waddle';
    var baseY = getBirdBaseY(bird);
    var tSec = now * 0.001;
    var nowEpoch = Date.now();
    var isFeeding = evalRes.mood === 'feeding';
    var isDisplaying = nowEpoch < state.field.displayUntil;
    var foodDrop = state.field.foodDrop;
    var hasActiveAcceptedFood =
      foodDrop && foodDrop.accepted && nowEpoch - foodDrop.droppedAt < 7500;

    var goalX = state.field.targetX;
    var goalY = state.field.targetY;
    var followRate = 3.4;

    if (state.field.isDragging) {
      goalX = clampNumber(state.field.pointerX, 0.08, 0.92);
      goalY = clampNumber(state.field.pointerY, 0.14, 0.84);
      followRate = 18;
    } else if (hasActiveAcceptedFood && evalRes.envScore >= 55) {
      var foodX = typeof foodDrop.x === 'number' ? foodDrop.x : 0.5;
      var sideSign = state.field.posX <= foodX ? -1 : 1;
      goalX = clampNumber(foodX + sideSign * 0.07, 0.12, 0.88);
      goalY = grounded ? clampNumber(baseY + 0.03, 0.65, 0.79) : 0.68;
      followRate = 4.2;
      state.field.facing = foodX >= state.field.posX ? 1 : -1;
    } else if (nowEpoch < state.field.manualMoveUntil) {
      goalX = clampNumber(state.field.targetX, 0.1, 0.9);
      goalY = grounded
        ? clampNumber(state.field.targetY, 0.58, 0.81)
        : clampNumber(state.field.targetY, 0.16, 0.76);
      followRate = 4.5;
    } else if (state.field.pointerInside && state.field.mouseFollow) {
      var px = clampNumber(state.field.pointerX, 0.08, 0.92);
      var py = clampNumber(state.field.pointerY, 0.14, 0.82);

      if (evalRes.mood === 'hidden') {
        goalX = px > 0.5 ? 0.16 : 0.84;
        goalY = grounded ? 0.66 : 0.28;
        followRate = 2.4;
      } else if (evalRes.mood === 'cautious') {
        var dxP = px - state.field.posX;
        state.field.facing = dxP >= 0 ? 1 : -1;
        if (state.field.lastPointerSpeed > 0.045) {
          goalX = clampNumber(state.field.posX - state.field.facing * 0.12, 0.14, 0.86);
        } else {
          goalX = clampNumber(px - state.field.facing * 0.18, 0.12, 0.88);
        }
        goalY = grounded ? clampNumber(baseY, 0.6, 0.78) : clampNumber(py * 0.6 + baseY * 0.4, 0.2, 0.68);
        followRate = 2.6;
      } else {
        var gapX = state.field.posX <= px ? -0.055 : 0.055;
        goalX = clampNumber(px + gapX, 0.1, 0.9);
        if (grounded) {
          goalY = clampNumber(Math.max(0.6, py * 0.42 + baseY * 0.58), 0.6, 0.81);
        } else {
          goalY = clampNumber(py, 0.16, 0.74);
        }
        followRate = loco === 'fly' ? 4.4 : 3.2;
      }
    } else {
      // Natural autonomous habitat behavior when pointer is outside or follow disabled
      if (evalRes.mood === 'hidden') {
        goalX = 0.82;
        goalY = grounded ? 0.65 : 0.28;
        followRate = 2.0;
      } else if (loco === 'soar') {
        goalX = 0.5 + Math.sin(tSec * 0.42) * 0.24;
        goalY = baseY + Math.sin(tSec * 0.84) * 0.07;
        followRate = 2.2;
      } else if (loco === 'fly') {
        goalX = 0.5 + Math.sin(tSec * 0.68) * 0.17;
        goalY = baseY + Math.cos(tSec * 1.15) * 0.06;
        followRate = 2.6;
      } else {
        // Gentle foraging patrol on shore/savanna/ice
        goalX = 0.5 + Math.sin(tSec * 0.34) * 0.14;
        goalY = clampNumber(baseY + Math.sin(tSec * 0.7) * 0.015, 0.62, 0.78);
        followRate = 1.8;
      }
    }

    var stepFactor = 1 - Math.exp(-followRate * dt);
    var prevX = state.field.posX;
    var prevY = state.field.posY;
    state.field.posX += (goalX - state.field.posX) * stepFactor;
    state.field.posY += (goalY - state.field.posY) * stepFactor;

    var vx = (state.field.posX - prevX) / dt;
    var vy = (state.field.posY - prevY) / dt;
    var speed = Math.hypot(vx, vy);

    if (Math.abs(vx) > 0.018) {
      state.field.facing = vx > 0 ? 1 : -1;
    } else if (state.field.pointerInside && state.field.mouseFollow && !state.field.isDragging && evalRes.mood !== 'hidden') {
      var lookDx = state.field.pointerX - state.field.posX;
      if (Math.abs(lookDx) > 0.04) {
        state.field.facing = lookDx > 0 ? 1 : -1;
      }
    }

    var flapSpeed = 3.0;
    if (loco === 'fly') {
      flapSpeed = 10.5 + Math.min(8, speed * 24);
    } else if (loco === 'soar') {
      flapSpeed = speed > 0.14 ? 5.8 : 2.2;
    } else if (state.field.isDragging || isDisplaying) {
      flapSpeed = 7.4;
    } else if (isFeeding) {
      flapSpeed = 4.6;
    }
    if (state.field.weather === 'rain') {
      flapSpeed *= 1.15;
    }
    state.field.wingPhase += dt * flapSpeed;

    if (grounded) {
      var strideSpeed = speed * 26 + (isDisplaying ? 4.8 : 0);
      state.field.walkPhase += dt * strideSpeed;
    } else {
      state.field.walkPhase += dt * 1.5;
    }

    state.field.lastPointerSpeed *= 0.84;
  }

  function drawAnimatedBird(ctx2d, bird, evalRes, bx, by, birdScale, tSec, timeOfDay) {
    var app = bird.appearance || {};
    var bodyType = app.bodyType || 'percher';
    var loco = app.locomotion || 'fly';
    var tailStyle = app.tailStyle || 'short';
    var crest = app.crest || 'none';
    var primary = app.primary || '#1d4ed8';
    var secondary = app.secondary || '#111827';
    var belly = app.belly || '#f5efe6';
    var accent = app.accent || '#dc2626';
    var beakColor = app.beak || '#44403c';
    var legColor = app.legs || '#44403c';

    var nowEpoch = Date.now();
    var isFeeding = evalRes.mood === 'feeding';
    var isHidden = evalRes.mood === 'hidden';
    var isDisplaying = isFeeding || nowEpoch < state.field.displayUntil;
    var wingWave = Math.sin(state.field.wingPhase);
    var walkStride = Math.sin(state.field.walkPhase);
    var facing = state.field.facing >= 0 ? 1 : -1;
    var grounded = loco === 'wade_walk' || loco === 'waddle';

    // Body tilt & bob according to habit
    var bodyTilt = 0;
    var bobY = 0;
    if (loco === 'waddle') {
      bodyTilt = walkStride * 0.1;
      bobY = Math.abs(walkStride) * 2.4;
    } else if (loco === 'wade_walk') {
      bobY = isFeeding ? Math.abs(Math.sin(tSec * 4.5)) * 4.5 : Math.abs(walkStride) * 1.8;
      if (isFeeding) bodyTilt = 0.28 * Math.max(0, Math.sin(tSec * 4.5));
    } else if (loco === 'soar') {
      bodyTilt = -0.06 + Math.sin(tSec * 1.3) * 0.1;
      bobY = Math.sin(tSec * 1.8) * 3.5;
    } else {
      bodyTilt = -0.08 + wingWave * 0.05;
      bobY = -wingWave * 2.2;
    }

    if (isHidden) {
      bobY += 4;
      bodyTilt += 0.15;
    }

    ctx2d.save();
    ctx2d.translate(bx, by + bobY);
    ctx2d.globalAlpha = isHidden ? 0.56 : evalRes.mood === 'cautious' ? 0.88 : 0.99;

    // Ground or water contact shadow
    if (grounded || by > 240) {
      ctx2d.save();
      ctx2d.fillStyle = timeOfDay === 'night' ? 'rgba(6, 10, 14, 0.42)' : 'rgba(24, 21, 18, 0.22)';
      var shadowY = grounded ? 42 * birdScale : 54 * birdScale;
      var shadowW = (bodyType === 'peafowl' && isDisplaying ? 44 : 28) * birdScale;
      ctx2d.beginPath();
      ctx2d.ellipse(0, shadowY, shadowW, 6.5 * birdScale, 0, 0, Math.PI * 2);
      ctx2d.fill();
      ctx2d.restore();
    }

    ctx2d.scale(facing * birdScale, birdScale);
    ctx2d.rotate(bodyTilt);

    // Subtle atmospheric lighting overlay helper
    function applyPlumageLighting(alphaScale) {
      if (timeOfDay === 'night') {
        ctx2d.fillStyle = 'rgba(14, 26, 42, ' + 0.34 * alphaScale + ')';
      } else if (timeOfDay === 'dusk') {
        ctx2d.fillStyle = 'rgba(180, 92, 54, ' + 0.14 * alphaScale + ')';
      } else if (timeOfDay === 'dawn') {
        ctx2d.fillStyle = 'rgba(242, 200, 145, ' + 0.12 * alphaScale + ')';
      }
    }

    // 1. TAIL FEATHERS (drawn behind torso)
    ctx2d.save();
    if (tailStyle === 'peacock_train') {
      if (isDisplaying) {
        // Grand fanned ocelli peacock train
        var fanCount = 11;
        for (var p = 0; p < fanCount; p++) {
          var ang = -Math.PI * 0.92 + (p / (fanCount - 1)) * Math.PI * 0.95;
          var len = 64 + (p % 2) * 6;
          var fx = -10 + Math.cos(ang) * len;
          var fy = -4 + Math.sin(ang) * len;
          ctx2d.strokeStyle = secondary;
          ctx2d.lineWidth = 5.5;
          ctx2d.lineCap = 'round';
          ctx2d.beginPath();
          ctx2d.moveTo(-10, -2);
          ctx2d.lineTo(fx, fy);
          ctx2d.stroke();

          // Iridescent eyespot (ocellus)
          ctx2d.fillStyle = accent;
          ctx2d.beginPath();
          ctx2d.ellipse(fx, fy, 6.2, 5.2, ang, 0, Math.PI * 2);
          ctx2d.fill();
          ctx2d.fillStyle = primary;
          ctx2d.beginPath();
          ctx2d.arc(fx, fy, 3.1, 0, Math.PI * 2);
          ctx2d.fill();
        }
      } else {
        // Long trailing train
        ctx2d.fillStyle = secondary;
        ctx2d.beginPath();
        ctx2d.moveTo(-12, 2);
        ctx2d.quadraticCurveTo(-52, 10, -76, 28);
        ctx2d.quadraticCurveTo(-50, 26, -12, 10);
        ctx2d.closePath();
        ctx2d.fill();
        ctx2d.fillStyle = accent;
        [-42, -56, -68].forEach(function (ox, idx) {
          ctx2d.beginPath();
          ctx2d.arc(ox, 13 + idx * 5, 2.8, 0, Math.PI * 2);
          ctx2d.fill();
        });
      }
    } else if (tailStyle === 'lyre') {
      if (isDisplaying) {
        // Raised twin S-curved lyrebird harp tail
        ctx2d.strokeStyle = primary;
        ctx2d.lineWidth = 4.5;
        ctx2d.beginPath();
        ctx2d.moveTo(-12, -2);
        ctx2d.bezierCurveTo(-48, -28, -50, -64, -22, -74);
        ctx2d.stroke();
        ctx2d.beginPath();
        ctx2d.moveTo(-10, 0);
        ctx2d.bezierCurveTo(-36, -34, -32, -62, -6, -70);
        ctx2d.stroke();
        // Delicate silver harp filaments
        ctx2d.strokeStyle = accent;
        ctx2d.lineWidth = 1.4;
        for (var lf = 0; lf < 6; lf++) {
          ctx2d.beginPath();
          ctx2d.moveTo(-12, -6);
          ctx2d.quadraticCurveTo(-28 - lf * 2, -32 - lf * 5, -16 - lf * 2, -56 - lf * 2);
          ctx2d.stroke();
        }
      } else {
        ctx2d.fillStyle = secondary;
        ctx2d.beginPath();
        ctx2d.moveTo(-14, 2);
        ctx2d.lineTo(-54, 14);
        ctx2d.lineTo(-52, 20);
        ctx2d.lineTo(-14, 8);
        ctx2d.closePath();
        ctx2d.fill();
      }
    } else if (tailStyle === 'quetzal_ribbons') {
      var wave1 = Math.sin(tSec * 3.1) * 9;
      var wave2 = Math.cos(tSec * 2.7) * 9;
      ctx2d.strokeStyle = primary;
      ctx2d.lineWidth = 4;
      ctx2d.lineCap = 'round';
      ctx2d.beginPath();
      ctx2d.moveTo(-14, 6);
      ctx2d.bezierCurveTo(-36, 20 + wave1, -60, 32 - wave2, -84, 42 + wave1 * 0.7);
      ctx2d.stroke();
      ctx2d.strokeStyle = secondary;
      ctx2d.beginPath();
      ctx2d.moveTo(-13, 8);
      ctx2d.bezierCurveTo(-32, 26 + wave2, -55, 38 + wave1, -76, 52 + wave2 * 0.7);
      ctx2d.stroke();
    } else if (tailStyle === 'magpie_long' || tailStyle === 'macaw_long') {
      var tailWag = Math.sin(tSec * 2.8) * 4;
      ctx2d.fillStyle = primary;
      ctx2d.beginPath();
      ctx2d.moveTo(-14, 0);
      ctx2d.lineTo(-72, 8 + tailWag);
      ctx2d.lineTo(-68, 15 + tailWag);
      ctx2d.lineTo(-14, 8);
      ctx2d.closePath();
      ctx2d.fill();
      if (tailStyle === 'magpie_long') {
        ctx2d.fillStyle = '#f8fafc';
        ctx2d.beginPath();
        ctx2d.arc(-68, 11.5 + tailWag, 3.6, 0, Math.PI * 2);
        ctx2d.fill();
      } else {
        ctx2d.fillStyle = secondary;
        ctx2d.fillRect(-52, 8 + tailWag * 0.6, 16, 4);
      }
    } else if (tailStyle === 'forked') {
      ctx2d.fillStyle = primary;
      ctx2d.beginPath();
      ctx2d.moveTo(-14, 0);
      ctx2d.lineTo(-48, -6);
      ctx2d.lineTo(-34, 4);
      ctx2d.lineTo(-48, 14);
      ctx2d.lineTo(-14, 7);
      ctx2d.closePath();
      ctx2d.fill();
    } else if (tailStyle === 'white_fan') {
      ctx2d.fillStyle = secondary;
      ctx2d.beginPath();
      ctx2d.moveTo(-16, -2);
      ctx2d.lineTo(-48, -11);
      ctx2d.quadraticCurveTo(-54, 4, -47, 16);
      ctx2d.lineTo(-16, 9);
      ctx2d.closePath();
      ctx2d.fill();
    } else if (tailStyle === 'long_plumes') {
      ctx2d.fillStyle = secondary;
      ctx2d.beginPath();
      ctx2d.moveTo(-16, 2);
      ctx2d.lineTo(-56, 12);
      ctx2d.lineTo(-52, 17);
      ctx2d.lineTo(-16, 8);
      ctx2d.closePath();
      ctx2d.fill();
    } else if (tailStyle === 'plume') {
      ctx2d.fillStyle = secondary;
      ctx2d.beginPath();
      ctx2d.ellipse(-22, 0, 12, 8, -0.25, 0, Math.PI * 2);
      ctx2d.fill();
    } else if (tailStyle === 'short_fan' || tailStyle === 'short') {
      ctx2d.fillStyle = secondary;
      ctx2d.beginPath();
      ctx2d.moveTo(-14, 0);
      ctx2d.lineTo(-32, 4);
      ctx2d.lineTo(-30, 11);
      ctx2d.lineTo(-14, 7);
      ctx2d.closePath();
      ctx2d.fill();
    }
    ctx2d.restore();

    // 2. BACK WING (extended during flight, soaring, dragging, or display)
    var wingOut =
      loco === 'fly' || loco === 'soar' || state.field.isDragging || isDisplaying;
    if (wingOut && bodyType !== 'penguin' && bodyType !== 'cassowary') {
      var backWingLift = loco === 'soar' ? -24 + wingWave * 6 : -28 + wingWave * 18;
      var wingSpanBack = bodyType === 'albatross' ? -56 : bodyType === 'raptor' ? -44 : -34;
      ctx2d.save();
      ctx2d.fillStyle = secondary;
      ctx2d.beginPath();
      ctx2d.moveTo(-2, -6);
      ctx2d.quadraticCurveTo(wingSpanBack * 0.5, backWingLift - 12, wingSpanBack, backWingLift);
      ctx2d.quadraticCurveTo(-12, -2, -2, 2);
      ctx2d.closePath();
      ctx2d.fill();
      ctx2d.restore();
    }

    // 3. LEGS & FEET
    ctx2d.save();
    ctx2d.strokeStyle = legColor;
    ctx2d.fillStyle = legColor;
    ctx2d.lineCap = 'round';
    ctx2d.lineJoin = 'round';

    if (loco === 'fly' || loco === 'soar') {
      // Tucked legs neatly behind body in flight
      ctx2d.lineWidth = 2.5;
      ctx2d.beginPath();
      ctx2d.moveTo(-8, 12);
      ctx2d.lineTo(-22, 16);
      ctx2d.stroke();
    } else if (
      bodyType === 'crane' ||
      bodyType === 'shoebill' ||
      bodyType === 'secretary' ||
      bodyType === 'cassowary'
    ) {
      var legLen = bodyType === 'cassowary' ? 28 : 34;
      var stepA = walkStride * 8;
      var stepB = -walkStride * 8;
      ctx2d.lineWidth = bodyType === 'cassowary' ? 4.2 : 2.8;

      // Back leg
      ctx2d.beginPath();
      ctx2d.moveTo(-4, 12);
      ctx2d.lineTo(-6 + stepB * 0.4, 12 + legLen * 0.5);
      ctx2d.lineTo(-4 + stepB, 12 + legLen);
      ctx2d.lineTo(3 + stepB, 12 + legLen);
      ctx2d.stroke();

      // Front leg
      ctx2d.beginPath();
      ctx2d.moveTo(4, 12);
      ctx2d.lineTo(2 + stepA * 0.4, 12 + legLen * 0.5);
      ctx2d.lineTo(5 + stepA, 12 + legLen);
      ctx2d.lineTo(12 + stepA, 12 + legLen);
      ctx2d.stroke();
    } else if (bodyType === 'penguin') {
      // Short webbed feet beneath upright body
      ctx2d.lineWidth = 4;
      ctx2d.beginPath();
      ctx2d.moveTo(-6, 30);
      ctx2d.lineTo(-10 + walkStride * 4, 37);
      ctx2d.lineTo(-1 + walkStride * 4, 37);
      ctx2d.moveTo(6, 30);
      ctx2d.lineTo(4 - walkStride * 4, 37);
      ctx2d.lineTo(14 - walkStride * 4, 37);
      ctx2d.stroke();
    } else {
      // Grounded percher / peafowl / kakapo / lyrebird legs
      ctx2d.lineWidth = 2.6;
      ctx2d.beginPath();
      ctx2d.moveTo(-4, 13);
      ctx2d.lineTo(-5 + walkStride * 5, 32);
      ctx2d.lineTo(2 + walkStride * 5, 32);
      ctx2d.moveTo(4, 13);
      ctx2d.lineTo(3 - walkStride * 5, 32);
      ctx2d.lineTo(10 - walkStride * 5, 32);
      ctx2d.stroke();
    }
    ctx2d.restore();

    // 4. TORSO, NECK & HEAD SILHOUETTE BY BODY TYPE
    var headX = 20;
    var headY = -12;
    var headR = 10.5;
    var beakOpen = isFeeding || isDisplaying ? Math.abs(Math.sin(tSec * 5.2)) * 2.5 : 0;

    if (bodyType === 'penguin') {
      // Upright Emperor Penguin silhouette
      ctx2d.fillStyle = primary;
      ctx2d.beginPath();
      ctx2d.ellipse(0, 6, 15, 27, 0.06, 0, Math.PI * 2);
      ctx2d.fill();

      // White front belly
      ctx2d.fillStyle = belly;
      ctx2d.beginPath();
      ctx2d.ellipse(5, 8, 10, 22, 0.04, 0, Math.PI * 2);
      ctx2d.fill();

      // Golden ear/neck patch
      ctx2d.fillStyle = accent;
      ctx2d.beginPath();
      ctx2d.ellipse(6, -12, 5.5, 7, 0.2, 0, Math.PI * 2);
      ctx2d.fill();

      headX = 4;
      headY = -23;
      headR = 10.5;
      ctx2d.fillStyle = primary;
      ctx2d.beginPath();
      ctx2d.arc(headX, headY, headR, 0, Math.PI * 2);
      ctx2d.fill();

      // Flipper wing
      ctx2d.fillStyle = primary;
      ctx2d.save();
      ctx2d.translate(-2, -4);
      ctx2d.rotate(0.28 + walkStride * 0.22);
      ctx2d.beginPath();
      ctx2d.ellipse(0, 12, 4.5, 16, 0, 0, Math.PI * 2);
      ctx2d.fill();
      ctx2d.restore();
    } else if (bodyType === 'crane' || bodyType === 'secretary') {
      // Torso
      ctx2d.fillStyle = primary;
      ctx2d.beginPath();
      ctx2d.ellipse(0, 4, 21, 12, -0.08, 0, Math.PI * 2);
      ctx2d.fill();

      // Graceful S-curved neck
      var nodX = isFeeding ? 8 : 0;
      var nodY = isFeeding ? 14 : 0;
      headX = 18 + nodX;
      headY = -26 + nodY;
      headR = 7.8;

      ctx2d.strokeStyle = bodyType === 'crane' ? secondary : primary;
      ctx2d.lineWidth = 7.5;
      ctx2d.lineCap = 'round';
      ctx2d.beginPath();
      ctx2d.moveTo(12, 2);
      ctx2d.quadraticCurveTo(22, -10, headX, headY + 2);
      ctx2d.stroke();

      ctx2d.fillStyle = primary;
      ctx2d.beginPath();
      ctx2d.arc(headX, headY, headR, 0, Math.PI * 2);
      ctx2d.fill();

      if (bodyType === 'secretary') {
        // Reddish bare facial patch
        ctx2d.fillStyle = accent;
        ctx2d.beginPath();
        ctx2d.ellipse(headX + 3, headY, 4.5, 3.2, 0, 0, Math.PI * 2);
        ctx2d.fill();
      }
    } else if (bodyType === 'shoebill') {
      ctx2d.fillStyle = primary;
      ctx2d.beginPath();
      ctx2d.ellipse(-2, 4, 20, 14, -0.25, 0, Math.PI * 2);
      ctx2d.fill();

      // Thick neck + large broad head
      headX = 15;
      headY = -18 + (isFeeding ? 12 : 0);
      headR = 11.5;
      ctx2d.strokeStyle = primary;
      ctx2d.lineWidth = 12;
      ctx2d.lineCap = 'round';
      ctx2d.beginPath();
      ctx2d.moveTo(8, 0);
      ctx2d.lineTo(headX, headY + 4);
      ctx2d.stroke();

      ctx2d.fillStyle = primary;
      ctx2d.beginPath();
      ctx2d.arc(headX, headY, headR, 0, Math.PI * 2);
      ctx2d.fill();
    } else if (bodyType === 'cassowary') {
      // Shaggy black body
      ctx2d.fillStyle = primary;
      ctx2d.beginPath();
      ctx2d.ellipse(-2, 4, 24, 17, -0.08, 0, Math.PI * 2);
      ctx2d.fill();

      // Brilliant cobalt-blue neck
      headX = 20;
      headY = -20;
      headR = 9;
      ctx2d.strokeStyle = secondary;
      ctx2d.lineWidth = 10;
      ctx2d.lineCap = 'round';
      ctx2d.beginPath();
      ctx2d.moveTo(14, 0);
      ctx2d.quadraticCurveTo(21, -8, headX, headY + 2);
      ctx2d.stroke();

      ctx2d.fillStyle = secondary;
      ctx2d.beginPath();
      ctx2d.arc(headX, headY, headR, 0, Math.PI * 2);
      ctx2d.fill();

      // Scarlet neck wattles
      ctx2d.fillStyle = accent;
      ctx2d.beginPath();
      ctx2d.ellipse(22, -6, 3.2, 6.5, 0.2, 0, Math.PI * 2);
      ctx2d.fill();
    } else if (bodyType === 'peafowl') {
      ctx2d.fillStyle = secondary;
      ctx2d.beginPath();
      ctx2d.ellipse(-2, 5, 21, 13, -0.1, 0, Math.PI * 2);
      ctx2d.fill();

      headX = 18;
      headY = -22 + (isFeeding ? 10 : 0);
      headR = 7.8;
      ctx2d.strokeStyle = primary;
      ctx2d.lineWidth = 8.5;
      ctx2d.lineCap = 'round';
      ctx2d.beginPath();
      ctx2d.moveTo(11, 2);
      ctx2d.quadraticCurveTo(20, -9, headX, headY + 2);
      ctx2d.stroke();

      ctx2d.fillStyle = primary;
      ctx2d.beginPath();
      ctx2d.arc(headX, headY, headR, 0, Math.PI * 2);
      ctx2d.fill();
    } else if (bodyType === 'owl') {
      // Rounded Barn Owl torso + speckled breast
      ctx2d.fillStyle = primary;
      ctx2d.beginPath();
      ctx2d.ellipse(-2, 4, 21, 14, -0.18, 0, Math.PI * 2);
      ctx2d.fill();
      ctx2d.fillStyle = belly;
      ctx2d.beginPath();
      ctx2d.ellipse(2, 7, 16, 10, -0.18, 0, Math.PI * 2);
      ctx2d.fill();

      headX = 15;
      headY = -12;
      headR = 13;
      ctx2d.fillStyle = primary;
      ctx2d.beginPath();
      ctx2d.arc(headX, headY, headR, 0, Math.PI * 2);
      ctx2d.fill();
    } else if (bodyType === 'kakapo') {
      // Plump mossy green Kakapo silhouette
      ctx2d.fillStyle = primary;
      ctx2d.beginPath();
      ctx2d.ellipse(-2, 5, 22, 16, -0.22, 0, Math.PI * 2);
      ctx2d.fill();
      ctx2d.fillStyle = belly;
      ctx2d.beginPath();
      ctx2d.ellipse(3, 8, 15, 11, -0.2, 0, Math.PI * 2);
      ctx2d.fill();

      headX = 16;
      headY = -11;
      headR = 12;
      ctx2d.fillStyle = primary;
      ctx2d.beginPath();
      ctx2d.arc(headX, headY, headR, 0, Math.PI * 2);
      ctx2d.fill();
    } else {
      // Streamlined general torso (raptor, albatross, petrel, parrot, quetzal, kingfisher, puffin, percher, lyrebird)
      ctx2d.fillStyle = primary;
      ctx2d.beginPath();
      ctx2d.ellipse(-2, 3, 22, 12.5, -0.1, 0, Math.PI * 2);
      ctx2d.fill();

      // Belly plumage contrast
      ctx2d.fillStyle = belly;
      ctx2d.beginPath();
      ctx2d.ellipse(2, 7.5, 16, 8, -0.08, 0, Math.PI * 2);
      ctx2d.fill();

      // Head
      headX = bodyType === 'albatross' ? 22 : 17;
      headY = -8;
      headR = bodyType === 'puffin' || bodyType === 'parrot' || bodyType === 'kingfisher' ? 10.8 : 9.6;

      var headFill = primary;
      if (crest === 'white_head') headFill = secondary;
      else if (bird.id === 'taiwan-blue-magpie') headFill = secondary;
      else if (bodyType === 'puffin') headFill = primary;

      ctx2d.fillStyle = headFill;
      ctx2d.beginPath();
      ctx2d.arc(headX, headY, headR, 0, Math.PI * 2);
      ctx2d.fill();

      if (bodyType === 'puffin') {
        // White puffin cheek mask
        ctx2d.fillStyle = secondary;
        ctx2d.beginPath();
        ctx2d.ellipse(headX + 2, headY + 1, 7.5, 7, 0, 0, Math.PI * 2);
        ctx2d.fill();
      } else if (bodyType === 'kingfisher') {
        // Orange ear patch
        ctx2d.fillStyle = belly;
        ctx2d.beginPath();
        ctx2d.ellipse(headX - 1, headY + 3, 5, 3.6, 0, 0, Math.PI * 2);
        ctx2d.fill();
      } else if (bodyType === 'parrot') {
        // Bare cream macaw cheek patch
        ctx2d.fillStyle = '#fbf9f5';
        ctx2d.beginPath();
        ctx2d.ellipse(headX + 2.5, headY + 0.5, 6, 4.4, 0, 0, Math.PI * 2);
        ctx2d.fill();
      }
    }

    // 5. CRESTS & FACIAL MASKS
    ctx2d.save();
    if (crest === 'red_crown') {
      ctx2d.fillStyle = accent;
      ctx2d.beginPath();
      ctx2d.ellipse(headX - 1, headY - headR + 1.5, 5, 2.6, -0.1, 0, Math.PI * 2);
      ctx2d.fill();
    } else if (crest === 'fan_crest') {
      ctx2d.strokeStyle = primary;
      ctx2d.lineWidth = 1.4;
      [-4, 0, 4].forEach(function (dx) {
        ctx2d.beginPath();
        ctx2d.moveTo(headX - 1, headY - headR + 1);
        ctx2d.lineTo(headX - 2 + dx, headY - headR - 9);
        ctx2d.stroke();
        ctx2d.fillStyle = accent;
        ctx2d.beginPath();
        ctx2d.arc(headX - 2 + dx, headY - headR - 9, 1.8, 0, Math.PI * 2);
        ctx2d.fill();
      });
    } else if (crest === 'heart_face') {
      ctx2d.fillStyle = secondary;
      ctx2d.beginPath();
      ctx2d.ellipse(headX + 3, headY + 1, 8.5, 9.5, 0, 0, Math.PI * 2);
      ctx2d.fill();
      ctx2d.strokeStyle = accent;
      ctx2d.lineWidth = 1.4;
      ctx2d.stroke();
    } else if (crest === 'owl_disc') {
      ctx2d.fillStyle = accent;
      ctx2d.beginPath();
      ctx2d.ellipse(headX + 3, headY + 1, 7.5, 8.2, 0, 0, Math.PI * 2);
      ctx2d.fill();
    } else if (crest === 'fuzzy_crest') {
      ctx2d.fillStyle = primary;
      for (var fc = 0; fc < 5; fc++) {
        ctx2d.beginPath();
        ctx2d.arc(headX - 4 + fc * 2.5, headY - headR + 1, 3.2, 0, Math.PI * 2);
        ctx2d.fill();
      }
    } else if (crest === 'tuft') {
      ctx2d.fillStyle = secondary;
      ctx2d.beginPath();
      ctx2d.moveTo(headX - 8, headY - 5);
      ctx2d.lineTo(headX - 17, headY - 11);
      ctx2d.lineTo(headX - 10, headY - 1);
      ctx2d.closePath();
      ctx2d.fill();
    } else if (crest === 'quill_crest') {
      ctx2d.strokeStyle = secondary;
      ctx2d.lineWidth = 2.2;
      for (var qc = 0; qc < 4; qc++) {
        ctx2d.beginPath();
        ctx2d.moveTo(headX - 5, headY - 3);
        ctx2d.lineTo(headX - 16 - qc * 2, headY - 6 + qc * 3.2);
        ctx2d.stroke();
      }
    } else if (crest === 'casque') {
      // Cassowary horn casque helmet
      ctx2d.fillStyle = '#3f3f46';
      ctx2d.beginPath();
      ctx2d.moveTo(headX - 5, headY - 6);
      ctx2d.quadraticCurveTo(headX + 2, headY - 24, headX + 8, headY - 5);
      ctx2d.closePath();
      ctx2d.fill();
    }
    ctx2d.restore();

    // 6. BEAK (species-authentic geometry)
    ctx2d.save();
    ctx2d.fillStyle = beakColor;
    var bx0 = headX + headR - 2;
    var by0 = headY + 1;
    if (bodyType === 'shoebill') {
      // Huge broad shoe-shaped bill with terminal hook
      ctx2d.beginPath();
      ctx2d.moveTo(bx0 - 2, by0 - 6);
      ctx2d.quadraticCurveTo(bx0 + 22, by0 - 7, bx0 + 24, by0 + 4);
      ctx2d.lineTo(bx0 + 21, by0 + 9);
      ctx2d.quadraticCurveTo(bx0 + 10, by0 + 9 + beakOpen, bx0 - 2, by0 + 5 + beakOpen);
      ctx2d.closePath();
      ctx2d.fill();
    } else if (bodyType === 'puffin') {
      // Tall triangular orange-banded puffin bill
      ctx2d.fillStyle = accent;
      ctx2d.beginPath();
      ctx2d.moveTo(bx0 - 2, by0 - 6);
      ctx2d.lineTo(bx0 + 15, by0 + 1);
      ctx2d.lineTo(bx0 - 2, by0 + 7 + beakOpen);
      ctx2d.closePath();
      ctx2d.fill();
      ctx2d.fillStyle = '#facc15';
      ctx2d.fillRect(bx0 - 1, by0 - 4, 3.5, 9);
    } else if (bodyType === 'kingfisher' || bodyType === 'crane' || bodyType === 'albatross') {
      // Long sharp dagger/ocean bill
      var bLen = bodyType === 'crane' ? 20 : bodyType === 'albatross' ? 21 : 19;
      ctx2d.beginPath();
      ctx2d.moveTo(bx0 - 1, by0 - 3.2);
      ctx2d.lineTo(bx0 + bLen, by0);
      ctx2d.lineTo(bx0 - 1, by0 + 3.2 + beakOpen);
      ctx2d.closePath();
      ctx2d.fill();
    } else if (bodyType === 'raptor' || bodyType === 'owl' || bodyType === 'parrot' || bodyType === 'kakapo') {
      // Strongly hooked beak
      ctx2d.beginPath();
      ctx2d.moveTo(bx0 - 2, by0 - 4.5);
      ctx2d.quadraticCurveTo(bx0 + 12, by0 - 4, bx0 + 11, by0 + 6);
      ctx2d.quadraticCurveTo(bx0 + 4, by0 + 2 + beakOpen, bx0 - 2, by0 + 4 + beakOpen);
      ctx2d.closePath();
      ctx2d.fill();
    } else {
      // Songbird / peafowl pointed bill
      ctx2d.beginPath();
      ctx2d.moveTo(bx0 - 1, by0 - 3);
      ctx2d.lineTo(bx0 + 11, by0 + 0.5);
      ctx2d.lineTo(bx0 - 1, by0 + 3.2 + beakOpen);
      ctx2d.closePath();
      ctx2d.fill();
    }
    ctx2d.restore();

    // 7. EYE (with natural blink & nocturnal night-shine)
    var isBlinking = (tSec * 1.1) % 4.4 > 4.24;
    ctx2d.save();
    var eyeX = headX + 3.2;
    var eyeY = headY - 1.4;
    if (isBlinking) {
      ctx2d.strokeStyle = '#1c1917';
      ctx2d.lineWidth = 1.6;
      ctx2d.beginPath();
      ctx2d.moveTo(eyeX - 2.4, eyeY);
      ctx2d.lineTo(eyeX + 2.4, eyeY);
      ctx2d.stroke();
    } else {
      ctx2d.fillStyle = timeOfDay === 'night' ? '#fde68a' : '#111827';
      ctx2d.beginPath();
      ctx2d.arc(eyeX, eyeY, bodyType === 'owl' ? 2.8 : 2.2, 0, Math.PI * 2);
      ctx2d.fill();
      ctx2d.fillStyle = '#ffffff';
      ctx2d.beginPath();
      ctx2d.arc(eyeX + 0.7, eyeY - 0.7, 0.85, 0, Math.PI * 2);
      ctx2d.fill();
    }
    ctx2d.restore();

    // 8. FRONT WING (folded cleanly or dynamically flapping/soaring)
    if (bodyType !== 'penguin' && bodyType !== 'cassowary') {
      ctx2d.save();
      if (wingOut) {
        var frontLift = loco === 'soar' ? -10 - wingWave * 8 : -18 - wingWave * 22;
        var spanLen =
          bodyType === 'albatross' ? -58 : bodyType === 'raptor' ? -46 : bodyType === 'petrel' ? -42 : -32;
        ctx2d.fillStyle = primary;
        ctx2d.beginPath();
        ctx2d.moveTo(4, -2);
        ctx2d.quadraticCurveTo(spanLen * 0.45, frontLift - 12, spanLen, frontLift);
        ctx2d.quadraticCurveTo(spanLen * 0.4, frontLift * 0.4 + 10, -10, 8);
        ctx2d.closePath();
        ctx2d.fill();

        if (bodyType === 'parrot') {
          ctx2d.fillStyle = accent;
          ctx2d.beginPath();
          ctx2d.ellipse(-10, frontLift * 0.35 + 2, 10, 4.5, -0.3, 0, Math.PI * 2);
          ctx2d.fill();
        } else {
          ctx2d.fillStyle = secondary;
          ctx2d.beginPath();
          ctx2d.ellipse(spanLen * 0.72, frontLift * 0.78, 10, 4, -0.25, 0, Math.PI * 2);
          ctx2d.fill();
        }
      } else {
        // Folded wing silhouette with feather accent
        var flutter = isFeeding ? Math.sin(tSec * 9) * 0.14 : 0;
        ctx2d.translate(-2, 2);
        ctx2d.rotate(flutter);
        ctx2d.fillStyle = secondary;
        ctx2d.beginPath();
        ctx2d.ellipse(-3, 0, 16, 7.5, -0.14, 0, Math.PI * 2);
        ctx2d.fill();
        if (bodyType === 'parrot' || bird.id === 'lilac-breasted-roller') {
          ctx2d.fillStyle = accent;
          ctx2d.beginPath();
          ctx2d.ellipse(2, -1, 7, 3.2, -0.14, 0, Math.PI * 2);
          ctx2d.fill();
        }
      }
      ctx2d.restore();
    }

    // Subtle atmospheric lighting pass across silhouette
    if (timeOfDay === 'night' || timeOfDay === 'dusk' || timeOfDay === 'dawn') {
      ctx2d.save();
      ctx2d.globalCompositeOperation = 'source-atop';
      applyPlumageLighting(1);
      ctx2d.fillRect(-100, -90, 170, 160);
      ctx2d.restore();
    }

    ctx2d.restore();
  }

  function renderFieldSceneToContext(ctx2d, width, height, now, forCapture) {
    var bird = getBirdById(state.field.birdId) || DATA.birds[0];
    var habitat = state.field.habitat;
    var timeOfDay = state.field.timeOfDay;
    var weather = state.field.weather;
    var tSec = now * 0.001;
    var evalRes = evaluateFieldEcology(bird, habitat, timeOfDay, weather);

    if (!forCapture) {
      updateFieldBirdPhysics(bird, evalRes, now);
    }

    // 1. Sky gradient by time of day
    var skyGrad = ctx2d.createLinearGradient(0, 0, 0, height * 0.76);
    if (timeOfDay === 'dawn') {
      skyGrad.addColorStop(0, '#5a6f82');
      skyGrad.addColorStop(0.55, '#d3a588');
      skyGrad.addColorStop(1, '#f3dcc2');
    } else if (timeOfDay === 'dusk') {
      skyGrad.addColorStop(0, '#2c3650');
      skyGrad.addColorStop(0.55, '#8c5347');
      skyGrad.addColorStop(1, '#df9a6d');
    } else if (timeOfDay === 'night') {
      skyGrad.addColorStop(0, '#0c131d');
      skyGrad.addColorStop(0.65, '#192638');
      skyGrad.addColorStop(1, '#263848');
    } else {
      skyGrad.addColorStop(0, '#8db0c4');
      skyGrad.addColorStop(0.6, '#d7e3e4');
      skyGrad.addColorStop(1, '#f4efe4');
    }
    ctx2d.fillStyle = skyGrad;
    ctx2d.fillRect(0, 0, width, height);

    // Subtle stars & moon at night, sun disc at dawn/dusk/noon
    if (timeOfDay === 'night') {
      ctx2d.fillStyle = 'rgba(248, 246, 238, 0.65)';
      var stars = [
        [0.12, 0.14],
        [0.24, 0.09],
        [0.37, 0.18],
        [0.52, 0.11],
        [0.68, 0.08],
        [0.84, 0.15],
        [0.91, 0.24]
      ];
      stars.forEach(function (st) {
        ctx2d.beginPath();
        ctx2d.arc(width * st[0], height * st[1], 1.4, 0, Math.PI * 2);
        ctx2d.fill();
      });
      ctx2d.fillStyle = 'rgba(246, 241, 224, 0.85)';
      ctx2d.beginPath();
      ctx2d.arc(width * 0.82, height * 0.2, 18, 0, Math.PI * 2);
      ctx2d.fill();
    } else if (weather !== 'rain') {
      var sunY = timeOfDay === 'noon' ? height * 0.18 : height * 0.42;
      var sunX = timeOfDay === 'dusk' ? width * 0.22 : width * 0.78;
      ctx2d.fillStyle =
        timeOfDay === 'noon' ? 'rgba(255, 250, 232, 0.7)' : 'rgba(255, 224, 178, 0.62)';
      ctx2d.beginPath();
      ctx2d.arc(sunX, sunY, timeOfDay === 'noon' ? 22 : 28, 0, Math.PI * 2);
      ctx2d.fill();
    }

    // 2. Habitat terrain
    drawHabitatTerrain(ctx2d, width, height, habitat, timeOfDay, tSec);

    // 3. Mist layer behind subject
    if (weather === 'mist') {
      ctx2d.fillStyle = timeOfDay === 'night' ? 'rgba(180, 198, 210, 0.18)' : 'rgba(251, 249, 245, 0.36)';
      var shift = Math.sin(tSec * 0.45) * 18;
      ctx2d.beginPath();
      ctx2d.ellipse(width * 0.35 + shift, height * 0.56, width * 0.42, height * 0.12, 0, 0, Math.PI * 2);
      ctx2d.ellipse(width * 0.72 - shift, height * 0.64, width * 0.38, height * 0.11, 0, 0, Math.PI * 2);
      ctx2d.fill();
    }

    // 4. Dropped food marker (active for 7.5s)
    var foodDrop = state.field.foodDrop;
    if (foodDrop && Date.now() - foodDrop.droppedAt < 7500) {
      var dropAge = (Date.now() - foodDrop.droppedAt) / 1000;
      var fallT = Math.min(1, dropAge / 0.42);
      var fx = width * (typeof foodDrop.x === 'number' ? foodDrop.x : 0.5);
      var fy = height * (0.45 + 0.31 * fallT);
      ctx2d.save();
      ctx2d.fillStyle = foodDrop.accepted ? '#f4e8c1' : '#a8a29e';
      ctx2d.strokeStyle = foodDrop.accepted ? '#14532d' : '#57534e';
      ctx2d.lineWidth = 1.5;
      ctx2d.beginPath();
      ctx2d.arc(fx, fy, 6.5, 0, Math.PI * 2);
      ctx2d.fill();
      ctx2d.stroke();
      if (foodDrop.accepted) {
        ctx2d.font = '600 11px "Noto Sans TC", sans-serif';
        ctx2d.fillStyle = '#fbf9f5';
        ctx2d.textAlign = 'center';
        ctx2d.fillText(foodDrop.label, fx, fy + 20);
      }
      ctx2d.restore();
    }

    // 5. Animated Anatomical Bird Subject
    var app = bird.appearance || {};
    var moodSizeMult =
      evalRes.mood === 'feeding'
        ? 1.15
        : evalRes.mood === 'present'
        ? 1.02
        : evalRes.mood === 'cautious'
        ? 0.85
        : 0.7;
    var birdScale = (Math.min(width, height) / 360) * (app.scale || 1) * moodSizeMult;
    var bx = clampNumber(state.field.posX, 0.08, 0.92) * width;
    var by = clampNumber(state.field.posY, 0.14, 0.84) * height;

    drawAnimatedBird(ctx2d, bird, evalRes, bx, by, birdScale, tSec, timeOfDay);

    // 6. Foreground weather particles (rain or snow)
    if (weather === 'rain') {
      ctx2d.strokeStyle = 'rgba(226, 236, 242, 0.42)';
      ctx2d.lineWidth = 1;
      for (var rp = 0; rp < 42; rp++) {
        var rxPos = ((rp * 37 + tSec * 90) % (width + 40)) - 20;
        var ryPos = ((rp * 53 + tSec * 380) % (height + 40)) - 20;
        ctx2d.beginPath();
        ctx2d.moveTo(rxPos, ryPos);
        ctx2d.lineTo(rxPos - 7, ryPos + 18);
        ctx2d.stroke();
      }
    } else if (weather === 'snow') {
      ctx2d.fillStyle = 'rgba(255, 255, 255, 0.72)';
      for (var sp = 0; sp < 36; sp++) {
        var sxPos = ((sp * 43 + Math.sin(tSec + sp) * 18) % width + width) % width;
        var syPos = ((sp * 61 + tSec * 42) % (height + 20)) - 10;
        ctx2d.beginPath();
        ctx2d.arc(sxPos, syPos, sp % 2 === 0 ? 2.1 : 1.4, 0, Math.PI * 2);
        ctx2d.fill();
      }
    }

    // 7. Camera Viewfinder Overlay (live viewfinder only)
    if (!forCapture) {
      // Subtle rule-of-thirds corner guides
      ctx2d.strokeStyle = 'rgba(255, 255, 255, 0.22)';
      ctx2d.lineWidth = 1;
      [width / 3, (width * 2) / 3].forEach(function (gx) {
        ctx2d.beginPath();
        ctx2d.moveTo(gx, 14);
        ctx2d.lineTo(gx, height - 28);
        ctx2d.stroke();
      });

      // Autofocus bracket around animated bird subject
      var bPadX = 52 * birdScale;
      var bPadY = 44 * birdScale;
      var bracketLen = 11;
      ctx2d.strokeStyle = state.field.isDragging
        ? '#f5efe6'
        : state.field.hoveringBird
        ? '#fde68a'
        : evalRes.tone === 'ideal'
        ? '#a7f3d0'
        : evalRes.tone === 'cautious'
        ? '#fde68a'
        : 'rgba(255,255,255,0.45)';
      ctx2d.lineWidth = state.field.isDragging || state.field.hoveringBird ? 2.2 : 1.7;

      var left = bx - bPadX;
      var right = bx + bPadX;
      var top = by - bPadY;
      var bottom = by + bPadY;

      ctx2d.beginPath();
      ctx2d.moveTo(left, top + bracketLen);
      ctx2d.lineTo(left, top);
      ctx2d.lineTo(left + bracketLen, top);

      ctx2d.moveTo(right - bracketLen, top);
      ctx2d.lineTo(right, top);
      ctx2d.lineTo(right, top + bracketLen);

      ctx2d.moveTo(left, bottom - bracketLen);
      ctx2d.lineTo(left, bottom);
      ctx2d.lineTo(left + bracketLen, bottom);

      ctx2d.moveTo(right - bracketLen, bottom);
      ctx2d.lineTo(right, bottom);
      ctx2d.lineTo(right, bottom - bracketLen);
      ctx2d.stroke();

      // Viewfinder exposure & mouse interaction readout bar
      var afNote = state.field.isDragging
        ? '自由拖曳定位'
        : Date.now() < state.field.displayUntil
        ? '習性動作展示中'
        : state.field.pointerInside && state.field.mouseFollow
        ? '滑鼠引導跟隨'
        : evalRes.moodLabel;

      ctx2d.fillStyle = 'rgba(20, 18, 16, 0.56)';
      ctx2d.fillRect(0, height - 26, width, 26);
      ctx2d.fillStyle = '#f5f2eb';
      ctx2d.font = '500 11px "IBM Plex Mono", monospace';
      ctx2d.textAlign = 'left';
      ctx2d.fillText(evalRes.exposure, 12, height - 9);
      ctx2d.textAlign = 'right';
      ctx2d.fillText('AF ' + afNote, width - 12, height - 9);
    }
  }

  function renderFieldFrame(now) {
    var canvas = els.fieldStageCanvas;
    if (!canvas || (els.catalogView && els.catalogView.hidden)) {
      state.field.rafId = null;
      return;
    }

    var prefersReducedMotion =
      window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion && now - state.field.lastDrawAt < 250) {
      state.field.rafId = window.requestAnimationFrame(renderFieldFrame);
      return;
    }
    state.field.lastDrawAt = now;

    var rect = canvas.getBoundingClientRect();
    var width = Math.max(300, Math.round(rect.width || 640));
    var height = Math.max(200, Math.round(rect.height || Math.round(width * 0.625)));
    var dpr = Math.min(window.devicePixelRatio || 1, 2);

    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }

    var ctx2d = canvas.getContext('2d');
    if (ctx2d) {
      ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
      renderFieldSceneToContext(ctx2d, width, height, now, false);
    }

    updateFieldStatusBar();
    state.field.rafId = window.requestAnimationFrame(renderFieldFrame);
  }

  function startFieldLoop() {
    if (state.field.rafId !== null) {
      window.cancelAnimationFrame(state.field.rafId);
    }
    state.field.rafId = window.requestAnimationFrame(renderFieldFrame);
  }

  function captureFieldPhoto() {
    var bird = getBirdById(state.field.birdId);
    if (!bird) return;

    var evalRes = evaluateFieldEcology(
      bird,
      state.field.habitat,
      state.field.timeOfDay,
      state.field.weather
    );

    if (AUDIO && AUDIO.playShutterSound) {
      AUDIO.playShutterSound();
    }

    if (els.fieldShutterFlash) {
      els.fieldShutterFlash.classList.add('is-flashing');
      setTimeout(function () {
        els.fieldShutterFlash.classList.remove('is-flashing');
      }, 150);
    }

    // Compose archival museum plate snapshot
    var snapCanvas = document.createElement('canvas');
    snapCanvas.width = 760;
    snapCanvas.height = 520;
    var sctx = snapCanvas.getContext('2d');
    if (!sctx) return;

    renderFieldSceneToContext(sctx, 760, 444, performance.now(), true);

    // Bottom warm-paper archival label plate
    sctx.fillStyle = '#fbf9f5';
    sctx.fillRect(0, 444, 760, 76);
    sctx.strokeStyle = '#d6d0c4';
    sctx.lineWidth = 1;
    sctx.beginPath();
    sctx.moveTo(0, 444.5);
    sctx.lineTo(760, 444.5);
    sctx.stroke();

    sctx.fillStyle = '#1c1917';
    sctx.font = '600 18px "Noto Serif TC", serif';
    sctx.textAlign = 'left';
    sctx.fillText(bird.nameZh + ' · ' + bird.scientific, 20, 474);

    sctx.fillStyle = '#57534e';
    sctx.font = '400 13px "Noto Sans TC", sans-serif';
    var metaLine =
      bird.accession +
      ' · ' +
      state.field.habitat +
      ' · ' +
      getTimeLabel(state.field.timeOfDay) +
      ' · ' +
      getWeatherLabel(state.field.weather) +
      ' · ' +
      evalRes.moodLabel;
    sctx.fillText(metaLine, 20, 499);

    var capturedTime = new Date().toLocaleTimeString('zh-TW', { hour12: false });
    sctx.textAlign = 'right';
    sctx.fillStyle = '#78716c';
    sctx.font = '400 12px "IBM Plex Mono", monospace';
    sctx.fillText(capturedTime, 740, 499);

    var dataUrl = '';
    try {
      dataUrl = snapCanvas.toDataURL('image/jpeg', 0.84);
    } catch (e) {
      return;
    }

    var record = {
      id: 'photo_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
      birdId: bird.id,
      birdName: bird.nameZh,
      scientific: bird.scientific,
      habitat: state.field.habitat,
      timeLabel: getTimeLabel(state.field.timeOfDay),
      weatherLabel: getWeatherLabel(state.field.weather),
      moodLabel: evalRes.moodLabel,
      distanceLabel: evalRes.distanceLabel,
      capturedAt: capturedTime,
      dataUrl: dataUrl
    };

    state.field.gallery.unshift(record);
    if (state.field.gallery.length > 12) {
      state.field.gallery = state.field.gallery.slice(0, 12);
    }
    saveFieldGallery();
    renderFieldGallery();

    state.field.logMessage =
      '快門已記錄：「' +
      bird.nameZh +
      '」— ' +
      evalRes.distanceLabel +
      '，相片已儲存至下方野外攝影紀錄相簿。';
    updateFieldStatusBar();
  }

  function renderFieldGallery() {
    if (!els.fieldGalleryGrid) return;
    var items = state.field.gallery || [];
    els.fieldGalleryCount.textContent =
      items.length > 0
        ? '已拍攝 ' + items.length + ' 張野外生態攝影紀錄（保存於本機）'
        : '尚未拍攝生態紀錄照片';
    els.fieldClearGalleryBtn.hidden = items.length === 0;

    if (items.length === 0) {
      els.fieldGalleryGrid.innerHTML =
        '<div class="field-gallery-empty">' +
        '調整上方棲地、日照時段與氣候後投餵相符食源，再點擊「拍攝生態照片」，您的野外攝影作品將會典藏於此。' +
        '</div>';
      return;
    }

    els.fieldGalleryGrid.innerHTML = items
      .map(function (item) {
        return (
          '<article class="field-photo-card">' +
          '<img class="field-photo-thumb" src="' +
          escapeHtml(item.dataUrl) +
          '" alt="' +
          escapeHtml(item.birdName + ' 野外攝影紀錄') +
          '" loading="lazy" />' +
          '<div class="field-photo-body">' +
          '<p class="field-photo-meta tabular-nums">' +
          escapeHtml(item.habitat + ' · ' + item.timeLabel + ' · ' + item.weatherLabel) +
          '</p>' +
          '<h4 class="field-photo-title">' +
          escapeHtml(item.birdName) +
          '</h4>' +
          '<p class="field-photo-note">' +
          escapeHtml(item.moodLabel + ' · ' + item.distanceLabel) +
          '</p>' +
          '<div class="field-photo-actions">' +
          '<button type="button" class="btn-link" data-download-photo="' +
          escapeHtml(item.id) +
          '">下載相片 (.jpg)</button>' +
          '<button type="button" class="btn-link" data-open-bird="' +
          escapeHtml(item.birdId) +
          '">查看標本</button>' +
          '<button type="button" class="btn-link" style="color:var(--ink-muted)" data-delete-photo="' +
          escapeHtml(item.id) +
          '">刪除</button>' +
          '</div>' +
          '</div>' +
          '</article>'
        );
      })
      .join('');
  }

  function downloadFieldPhoto(photoId) {
    var item = null;
    for (var i = 0; i < state.field.gallery.length; i++) {
      if (state.field.gallery[i].id === photoId) {
        item = state.field.gallery[i];
        break;
      }
    }
    if (!item || !item.dataUrl) return;
    var a = document.createElement('a');
    a.href = item.dataUrl;
    a.download = 'field-photo-' + item.birdId + '.jpg';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  function initFieldStudio() {
    var firstBird = getBirdById(state.field.birdId) || DATA.birds[0];
    if (firstBird) {
      getCachedBirdImage(firstBird);
      state.field.posX = 0.5;
      state.field.posY = getBirdBaseY(firstBird);
      state.field.targetX = 0.5;
      state.field.targetY = state.field.posY;
      var evalRes = evaluateFieldEcology(
        firstBird,
        state.field.habitat,
        state.field.timeOfDay,
        state.field.weather
      );
      state.field.logMessage = buildEnvGuidanceMessage(firstBird, evalRes);
    }
    syncFieldFollowButton();
    renderFieldStudioControls();
    renderFieldGallery();
    startFieldLoop();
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
    if (state.field.rafId === null) {
      startFieldLoop();
    }

    if (hash.indexOf('#/field/') === 0) {
      var targetFieldBirdId = decodeURIComponent(hash.slice('#/field/'.length));
      var targetBird = getBirdById(targetFieldBirdId);
      if (targetBird) {
        selectFieldBird(targetBird.id, true);
      }
      updateActiveNav('habitats');
      scrollToSection('field-studio-section');
      return;
    }

    if (hash === '#/atlas') {
      updateActiveNav('atlas');
      scrollToSection('atlas-section');
    } else if (hash === '#/habitats') {
      updateActiveNav('habitats');
      scrollToSection('habitats-section');
    } else if (hash === '#/field') {
      updateActiveNav('habitats');
      scrollToSection('field-studio-section');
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

    if (els.fieldBirdSelect) {
      els.fieldBirdSelect.addEventListener('change', function () {
        selectFieldBird(els.fieldBirdSelect.value, true);
      });
    }

    if (els.fieldMatchEnvBtn) {
      els.fieldMatchEnvBtn.addEventListener('click', matchNativeEnvironment);
    }

    if (els.fieldHabitatSelect) {
      els.fieldHabitatSelect.addEventListener('change', function () {
        state.field.habitat = els.fieldHabitatSelect.value;
        var bird = getBirdById(state.field.birdId);
        if (bird) {
          var evalRes = evaluateFieldEcology(
            bird,
            state.field.habitat,
            state.field.timeOfDay,
            state.field.weather
          );
          state.field.logMessage = buildEnvGuidanceMessage(bird, evalRes);
        }
        renderFieldStudioControls();
      });
    }

    if (els.fieldTimeGroup) {
      els.fieldTimeGroup.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-field-time]');
        if (!btn) return;
        state.field.timeOfDay = btn.getAttribute('data-field-time');
        var bird = getBirdById(state.field.birdId);
        if (bird) {
          var evalRes = evaluateFieldEcology(
            bird,
            state.field.habitat,
            state.field.timeOfDay,
            state.field.weather
          );
          state.field.logMessage = buildEnvGuidanceMessage(bird, evalRes);
        }
        renderFieldStudioControls();
      });
    }

    if (els.fieldWeatherGroup) {
      els.fieldWeatherGroup.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-field-weather]');
        if (!btn) return;
        state.field.weather = btn.getAttribute('data-field-weather');
        var bird = getBirdById(state.field.birdId);
        if (bird) {
          var evalRes = evaluateFieldEcology(
            bird,
            state.field.habitat,
            state.field.timeOfDay,
            state.field.weather
          );
          state.field.logMessage = buildEnvGuidanceMessage(bird, evalRes);
        }
        renderFieldStudioControls();
      });
    }

    if (els.fieldFeedGrid) {
      els.fieldFeedGrid.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-feed-food]');
        if (!btn) return;
        feedFieldBird(btn.getAttribute('data-feed-food'));
      });
    }

    if (els.fieldFollowToggleBtn) {
      els.fieldFollowToggleBtn.addEventListener('click', function () {
        state.field.mouseFollow = !state.field.mouseFollow;
        syncFieldFollowButton();
      });
    }

    if (els.fieldHabitBtn) {
      els.fieldHabitBtn.addEventListener('click', triggerFieldHabitAction);
    }

    if (els.fieldStageCanvas) {
      var getCanvasNormCoords = function (clientX, clientY) {
        var rect = els.fieldStageCanvas.getBoundingClientRect();
        var nx = clampNumber((clientX - rect.left) / Math.max(1, rect.width), 0, 1);
        var ny = clampNumber((clientY - rect.top) / Math.max(1, rect.height), 0, 1);
        return { x: nx, y: ny, rect: rect };
      };

      var isPointerOnBird = function (nx, ny, rect) {
        var dxPx = (nx - state.field.posX) * rect.width;
        var dyPx = (ny - state.field.posY) * rect.height;
        var bird = getBirdById(state.field.birdId);
        var scale = bird && bird.appearance ? bird.appearance.scale || 1 : 1;
        var hitR = 54 * scale * (Math.min(rect.width, rect.height) / 360);
        return Math.hypot(dxPx, dyPx) <= hitR;
      };

      els.fieldStageCanvas.addEventListener('pointermove', function (e) {
        var coords = getCanvasNormCoords(e.clientX, e.clientY);
        var moveDist = Math.hypot(
          coords.x - state.field.lastPointerX,
          coords.y - state.field.lastPointerY
        );
        state.field.lastPointerSpeed = Math.max(state.field.lastPointerSpeed * 0.6, moveDist);
        state.field.lastPointerX = coords.x;
        state.field.lastPointerY = coords.y;
        state.field.pointerX = coords.x;
        state.field.pointerY = coords.y;
        state.field.pointerInside = true;

        if (state.field.isDragging) {
          if (
            Math.hypot(e.clientX - state.field.dragStartPxX, e.clientY - state.field.dragStartPxY) > 5
          ) {
            state.field.dragMoved = true;
          }
          state.field.targetX = clampNumber(coords.x, 0.08, 0.92);
          state.field.targetY = clampNumber(coords.y, 0.14, 0.84);
        } else {
          var overBird = isPointerOnBird(coords.x, coords.y, coords.rect);
          state.field.hoveringBird = overBird;
          els.fieldStageCanvas.classList.toggle('is-hover-bird', overBird);
        }
      });

      els.fieldStageCanvas.addEventListener('pointerdown', function (e) {
        var coords = getCanvasNormCoords(e.clientX, e.clientY);
        state.field.pointerInside = true;
        state.field.pointerX = coords.x;
        state.field.pointerY = coords.y;
        state.field.dragStartPxX = e.clientX;
        state.field.dragStartPxY = e.clientY;
        state.field.dragMoved = false;

        if (isPointerOnBird(coords.x, coords.y, coords.rect)) {
          state.field.isDragging = true;
          state.field.hoveringBird = true;
          els.fieldStageCanvas.classList.add('is-dragging-bird');
          els.fieldStageCanvas.classList.remove('is-hover-bird');
          if (els.fieldStageCanvas.setPointerCapture) {
            try {
              els.fieldStageCanvas.setPointerCapture(e.pointerId);
            } catch (err) {
              // Ignore capture failure on synthetic pointers
            }
          }
        }
      });

      var endCanvasPointer = function (e, clicked) {
        if (state.field.isDragging) {
          state.field.isDragging = false;
          els.fieldStageCanvas.classList.remove('is-dragging-bird');
          if (els.fieldStageCanvas.releasePointerCapture) {
            try {
              els.fieldStageCanvas.releasePointerCapture(e.pointerId);
            } catch (err) {
              // Ignore if not captured
            }
          }
          if (!state.field.dragMoved) {
            state.field.displayUntil = Date.now() + 3600;
          }
          return;
        }
        if (clicked) {
          var coords = getCanvasNormCoords(e.clientX, e.clientY);
          var bird = getBirdById(state.field.birdId);
          state.field.targetX = clampNumber(coords.x, 0.1, 0.9);
          state.field.targetY =
            bird && isGroundedBird(bird)
              ? clampNumber(coords.y, 0.58, 0.81)
              : clampNumber(coords.y, 0.16, 0.76);
          state.field.manualMoveUntil = Date.now() + 3800;
          state.field.facing = coords.x >= state.field.posX ? 1 : -1;
        }
      };

      els.fieldStageCanvas.addEventListener('pointerup', function (e) {
        endCanvasPointer(e, true);
      });

      els.fieldStageCanvas.addEventListener('pointercancel', function (e) {
        endCanvasPointer(e, false);
      });

      els.fieldStageCanvas.addEventListener('pointerleave', function () {
        state.field.pointerInside = false;
        state.field.hoveringBird = false;
        els.fieldStageCanvas.classList.remove('is-hover-bird');
      });
    }

    if (els.fieldCallBtn) {
      els.fieldCallBtn.addEventListener('click', function () {
        toggleBirdCall(state.field.birdId);
      });
    }

    if (els.fieldCaptureBtn) {
      els.fieldCaptureBtn.addEventListener('click', captureFieldPhoto);
    }

    if (els.fieldClearGalleryBtn) {
      els.fieldClearGalleryBtn.addEventListener('click', function () {
        state.field.gallery = [];
        saveFieldGallery();
        renderFieldGallery();
      });
    }

    if (els.fieldGalleryGrid) {
      els.fieldGalleryGrid.addEventListener('click', function (e) {
        var dlBtn = e.target.closest('[data-download-photo]');
        if (dlBtn) {
          downloadFieldPhoto(dlBtn.getAttribute('data-download-photo'));
          return;
        }
        var openBtn = e.target.closest('[data-open-bird]');
        if (openBtn) {
          navigateToBird(openBtn.getAttribute('data-open-bird'));
          return;
        }
        var delBtn = e.target.closest('[data-delete-photo]');
        if (delBtn) {
          var pid = delBtn.getAttribute('data-delete-photo');
          state.field.gallery = state.field.gallery.filter(function (item) {
            return item.id !== pid;
          });
          saveFieldGallery();
          renderFieldGallery();
        }
      });
    }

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
      fieldBirdSelect: document.getElementById('field-bird-select'),
      fieldMatchEnvBtn: document.getElementById('field-match-env-btn'),
      fieldBirdMeta: document.getElementById('field-bird-meta'),
      fieldBirdTip: document.getElementById('field-bird-tip'),
      fieldHabitatSelect: document.getElementById('field-habitat-select'),
      fieldTimeGroup: document.getElementById('field-time-group'),
      fieldWeatherGroup: document.getElementById('field-weather-group'),
      fieldFeedGrid: document.getElementById('field-feed-grid'),
      fieldTrustReadout: document.getElementById('field-trust-readout'),
      fieldBehaviorStatus: document.getElementById('field-behavior-status'),
      fieldEnvSummary: document.getElementById('field-env-summary'),
      fieldPhotoRating: document.getElementById('field-photo-rating'),
      fieldStageCanvas: document.getElementById('field-stage-canvas'),
      fieldShutterFlash: document.getElementById('field-shutter-flash'),
      fieldObservationLog: document.getElementById('field-observation-log'),
      fieldFollowToggleBtn: document.getElementById('field-follow-toggle-btn'),
      fieldHabitBtn: document.getElementById('field-habit-btn'),
      fieldCallBtn: document.getElementById('field-call-btn'),
      fieldCaptureBtn: document.getElementById('field-capture-btn'),
      fieldGalleryCount: document.getElementById('field-gallery-count'),
      fieldClearGalleryBtn: document.getElementById('field-clear-gallery-btn'),
      fieldGalleryGrid: document.getElementById('field-gallery-grid'),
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
    initFieldStudio();
    startNewQuiz('mixed');
    bindEvents();
    handleRouteChange();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
