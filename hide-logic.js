/* ============================================================
   hide-logic.js  —  منطق لعبة «استغماية في ٦٠»
   ملف واحد، جافاسكريبت عادي، من غير مكتبات ولا شبكة ولا عشوائية.

   الاتفاقية زي ما الواجهة بتستعملها بالظبط:
     window.HideLogic.init(boardEl, onChange)   // onChange(state) مع كل تغيير
     window.HideLogic.applyMove(move)           // الواجهة بتبعت الحركة

   الحركات: setup{probes, ids} · hide{spotId} · probe{spotId} ·
            guessMode · guess{spotId} · timeout · restart

   الحالة: { phase, probesLeft, spots:{id:{status,note}}, hiddenSpot, found, reason }
     phase  : 'hide' | 'search' | 'guess' | 'done'
     status : 'unknown' | 'empty' | 'hint'
     reason : null | 'guess' | 'timeout'

   معرّفات الأماكن: اسم الغرفة-رقم المكان (living-0 · kitchen-2 · bed1-1)
   ============================================================ */
(function (root) {
  'use strict';

  // ==========================================================
  // ١) الأطوار وأكواد داخلية
  // ==========================================================
  var PHASE = { HIDE: 'hide', SEARCH: 'search', GUESS: 'guess', DONE: 'done' };
  var STATUS = { UNKNOWN: 'unknown', EMPTY: 'empty', HINT: 'hint' };
  var REASON = { GUESS: 'guess', TIMEOUT: 'timeout' };

  // أكواد رفض الحركة — بتروح في state.lastCode، الواجهة مش بتقراها
  var CODE = {
    NO_SPOTS: 'noSpots',
    BAD_SPOT: 'badSpot',
    WRONG_PHASE: 'wrongPhase',
    NO_PROBES: 'noProbes',
    ALREADY_PROBED: 'alreadyProbed',
    UNKNOWN_MOVE: 'unknownMove'
  };

  var DEFAULT_PROBES = 3;

  // ==========================================================
  // ٢) متغيرات الملف
  // ==========================================================
  var boardEl = null;        // #slot-search .room — بنقرا منه مواضع الأماكن على الشاشة
  var onChange = null;
  var probes = DEFAULT_PROBES;
  var ids = [];              // معرّفات الأماكن اللي جاية من الواجهة
  var spotMap = {};          // id -> { id, room, idx, label, gx, gy }
  var history = [];          // سجل الجولات (مرآة — الحساب الرسمي عند الواجهة)

  // ==========================================================
  // ٣) الحالة — نفس الكائن بيتعدّل مكانه
  // ==========================================================
  var state = {
    phase: PHASE.HIDE,
    probesLeft: DEFAULT_PROBES,
    spots: {},
    hiddenSpot: null,
    found: false,
    reason: null,
    // حقول زيادة (الواجهة بتتجاهلها): عرض ومساعدة في التجميع
    probesTotal: DEFAULT_PROBES,
    spotCount: 0,
    roundResult: null,
    lastNote: '',
    lastCode: ''
  };

  // ==========================================================
  // ٤) أدوات صغيرة
  // ==========================================================
  function toInt(v, fallback) {
    var n = parseInt(v, 10);
    return isNaN(n) ? fallback : n;
  }

  function clamp(n, lo, hi) {
    return n < lo ? lo : (n > hi ? hi : n);
  }

  function has(o, k) {
    return Object.prototype.hasOwnProperty.call(o, k);
  }

  // اسم الغرفة من المعرّف: bed1-1 -> bed1 ، living-0 -> living
  function roomFromId(id) {
    var s = String(id);
    var i = s.lastIndexOf('-');
    return i > 0 ? s.slice(0, i) : s;
  }

  // رقم المكان جوه الغرفة: bed1-2 -> 2
  function indexFromId(id) {
    var s = String(id);
    var i = s.lastIndexOf('-');
    var n = i >= 0 ? parseInt(s.slice(i + 1), 10) : NaN;
    return isNaN(n) ? null : n;
  }

  function labelOf(id) {
    var s = spotMap[id];
    return (s && s.label) ? s.label : String(id);
  }

  // ==========================================================
  // ٥) بناء قائمة الأماكن من ids
  //    الواجهة بتبعت مصفوفة نصوص، ولو بعتت كائنات بناخد منها كل حاجة
  // ==========================================================
  function buildSpots(input) {
    spotMap = {};
    ids = [];

    var arr = Array.isArray(input) ? input : [];
    for (var i = 0; i < arr.length; i++) {
      var item = arr[i];
      var id, label, room, idx;

      if (item && typeof item === 'object') {
        id = item.id != null ? String(item.id) : (item.spotId != null ? String(item.spotId) : '');
        if (!id) continue;
        room = item.room != null ? String(item.room) : roomFromId(id);
        idx = item.idx != null ? item.idx : indexFromId(id);
        label = item.name != null ? String(item.name) : (item.label != null ? String(item.label) : id);
      } else if (item != null) {
        id = String(item);
        if (!id) continue;
        room = roomFromId(id);
        idx = indexFromId(id);
        label = id;
      } else {
        continue;
      }

      if (has(spotMap, id)) continue;
      spotMap[id] = { id: id, room: room, idx: idx, label: label, gx: null, gy: null };
      ids.push(id);
    }

    return ids.length;
  }

  // ==========================================================
  // ٦) مواضع الأماكن على الشاشة
  //    boardEl هو #slot-search .room — بناخد منه مركز كل مكان،
  //    وبكده نقدر نقول «ناحية اليمين / الشمال / فوق / تحت».
  //    لو الشاشة مش ظاهرة أو مفيش DOM، بنكمل من غير اتجاه.
  // ==========================================================
  // الواجهة بتبني الأوضة من جديد لما حجم البيت يتغير، فالعنصر القديم بيتشال.
  // بنجيب العنصر الحالي بدل ما نفضل ماسكين عنصر مفصول.
  function currentBoard() {
    if (boardEl && boardEl.isConnected === false) boardEl = null;
    if (!boardEl && typeof document !== 'undefined' && document.querySelector) {
      try { boardEl = document.querySelector('#slot-search .room'); } catch (e) { boardEl = null; }
    }
    return boardEl;
  }

  function readGeometry() {
    var board = currentBoard();
    if (!board || typeof board.querySelectorAll !== 'function') return;

    var els;
    try { els = board.querySelectorAll('[data-spot]'); } catch (e) { return; }
    if (!els || !els.length) return;

    var found = {};
    var n = 0;
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      if (!el || typeof el.getAttribute !== 'function') continue;
      var id = el.getAttribute('data-spot');
      if (!id || !has(spotMap, id)) continue;
      if (typeof el.getBoundingClientRect !== 'function') continue;

      var r;
      try { r = el.getBoundingClientRect(); } catch (e2) { continue; }
      if (!r || (!r.width && !r.height)) continue;

      found[id] = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      n++;
    }

    // بنحدّث بس لو لقينا أغلب الأماكن، يعني الشاشة كانت ظاهرة فعلًا
    if (!n || n < Math.ceil(ids.length * 0.6)) return;
    for (var id2 in found) {
      if (!has(found, id2)) continue;
      if (has(spotMap, id2)) {
        spotMap[id2].gx = found[id2].x;
        spotMap[id2].gy = found[id2].y;
      }
    }
  }

  // اتجاه المكان المخبّى من المكان اللي اتفحص
  function directionTo(fromId, toId) {
    var a = spotMap[fromId], b = spotMap[toId];
    if (!a || !b) return '';
    if (a.gx === null || a.gy === null || b.gx === null || b.gy === null) return '';

    var dx = b.gx - a.gx;
    var dy = b.gy - a.gy;
    if (Math.abs(dx) >= Math.abs(dy)) {
      if (Math.abs(dx) < 1) return '';
      return dx > 0 ? 'يمين' : 'شمال';
    }
    return dy > 0 ? 'تحت' : 'فوق';
  }

  // جار؟ نفس الغرفة ورقم المكان جنبه
  function isNeighbour(a, b) {
    if (!a || !b) return false;
    if (a.room !== b.room) return false;
    if (a.idx === null || b.idx === null) return true;
    return Math.abs(a.idx - b.idx) === 1;
  }

  // ==========================================================
  // ٧) تلميح اللقطة الفاضية
  //    - غرفة تانية: فاضي وبس
  //    - نفس الغرفة: دفا، ولو جنب المكان المخبّى: أدفأ
  //    - الاتجاه بيتحسب من مواضع الأماكن على الشاشة لو متاحة
  // ==========================================================
  function hintFor(id) {
    var spot = spotMap[id];
    var hidden = spotMap[state.hiddenSpot];
    if (!spot || !hidden) return { status: STATUS.EMPTY, note: '' };

    if (spot.room !== hidden.room) {
      return { status: STATUS.EMPTY, note: '' };
    }

    var dir = directionTo(id, state.hiddenSpot);
    var near = isNeighbour(spot, hidden);

    var note = near ? 'أدفأ' : 'دفا — في نفس الأوضة';
    if (dir) note += '، ناحية ' + dir;
    return { status: STATUS.HINT, note: note };
  }

  // ==========================================================
  // ٨) إعادة الضبط
  // ==========================================================
  function blankSpots() {
    var o = {};
    for (var i = 0; i < ids.length; i++) o[ids[i]] = { status: STATUS.UNKNOWN, note: '' };
    state.spots = o;
    state.spotCount = ids.length;
  }

  function reset() {
    blankSpots();
    state.phase = PHASE.HIDE;
    state.probesLeft = probes;
    state.probesTotal = probes;
    state.hiddenSpot = null;
    state.found = false;
    state.reason = null;
    state.roundResult = null;
    state.lastCode = '';
    state.lastNote = '';
  }

  // ==========================================================
  // ٩) الإرسال للواجهة
  // ==========================================================
  function emit(type, extra) {
    if (typeof onChange !== 'function') return;
    var ev = { type: type };
    if (extra) for (var k in extra) if (has(extra, k)) ev[k] = extra[k];
    try {
      onChange(state, ev);
    } catch (e) {
      state.lastNote = 'خطأ في الواجهة: ' + (e && e.message ? e.message : e);
    }
  }

  function reject(code, note, type) {
    state.lastCode = code;
    state.lastNote = note;
    emit(type, { ok: false, code: code });
  }

  // ==========================================================
  // ١٠) الحركات
  // ==========================================================
  function moveSetup(move) {
    probes = clamp(toInt(move.probes, DEFAULT_PROBES), 1, 10);
    var input = move.ids != null ? move.ids : (move.spots != null ? move.spots : []);
    buildSpots(input);
    reset();
    if (!ids.length) {
      state.lastCode = CODE.NO_SPOTS;
      state.lastNote = 'مفيش أماكن اختباء';
      emit('setup', { ok: false, spotCount: 0 });
      return;
    }
    emit('setup', { ok: true, spotCount: ids.length });
  }

  function moveRestart() {
    if (!ids.length) {
      state.lastCode = CODE.NO_SPOTS;
      state.lastNote = 'مفيش أماكن اختباء';
      emit('restart', { ok: false });
      return;
    }
    reset();
    emit('restart', { ok: true });
  }

  function moveHide(move) {
    var id = move.spotId != null ? String(move.spotId) : '';

    if (!ids.length) {
      state.lastCode = CODE.NO_SPOTS;
      state.lastNote = 'مفيش أماكن اختباء';
      emit('hide', { ok: false });
      return;
    }
    if (!id || !has(spotMap, id)) {
      // منقفلش الجولة — لسه ينفع يختار مكان تاني
      reject(CODE.BAD_SPOT, 'المكان ده مش من أماكن البيت', 'hide');
      return;
    }

    // مسموح في طور التخبية، ومسموح كتغيير للاختيار قبل أول لقطة
    // (الواجهة بتسمح للاعب يدوس مكان تاني قبل «خلصت»)
    var canPick = state.phase === PHASE.HIDE ||
                  (state.phase === PHASE.SEARCH && state.probesLeft === state.probesTotal);
    if (!canPick) {
      reject(CODE.WRONG_PHASE, 'مش وقت التخبية', 'hide');
      return;
    }

    readGeometry();

    state.hiddenSpot = id;
    blankSpots();
    state.probesLeft = probes;
    state.probesTotal = probes;
    state.found = false;
    state.reason = null;
    state.roundResult = null;
    state.phase = PHASE.SEARCH;
    state.lastCode = '';
    state.lastNote = '';
    emit('hide', { ok: true });
  }

  function moveProbe(move) {
    var id = move.spotId != null ? String(move.spotId) : '';

    if (state.phase !== PHASE.SEARCH) {
      reject(CODE.WRONG_PHASE, 'مش وقت التدوير', 'probe');
      return;
    }
    if (!has(spotMap, id)) {
      reject(CODE.BAD_SPOT, 'المكان ده مش من أماكن البيت', 'probe');
      return;
    }
    if (state.probesLeft <= 0) {
      // اللقطات خلصت والتخمين لسه متاح، فالجولة مكمّلة
      reject(CODE.NO_PROBES, 'مفيش لقطات نور — خمّن', 'probe');
      return;
    }
    if (state.spots[id].status !== STATUS.UNKNOWN) {
      reject(CODE.ALREADY_PROBED, 'جربت المكان ده قبل كده', 'probe');
      return;
    }

    readGeometry();
    state.probesLeft -= 1;

    // إصابة: المكان المخبّى — بنعلّمه تلميح وبنكمل، الحسم بالتخمين
    if (id === state.hiddenSpot) {
      state.spots[id] = { status: STATUS.HINT, note: 'في حاجة بتتحرك هنا' };
      state.lastCode = '';
      state.lastNote = state.spots[id].note;
      emit('probe', { ok: true, hit: true });
      return;
    }

    var h = hintFor(id);
    state.spots[id] = { status: h.status, note: h.note };
    state.lastCode = '';
    state.lastNote = h.note || 'فاضي';
    emit('probe', { ok: true, hit: false });
  }

  function moveGuessMode() {
    if (state.phase !== PHASE.SEARCH) {
      reject(CODE.WRONG_PHASE, 'مش وقت التخمين', 'guessMode');
      return;
    }
    state.phase = PHASE.GUESS;
    state.lastCode = '';
    state.lastNote = 'آخر فرصة — دوس على المكان اللي شاكك فيه';
    emit('guessMode', { ok: true });
  }

  function finish(found) {
    state.found = found;
    state.reason = REASON.GUESS;
    state.phase = PHASE.DONE;
    state.roundResult = {
      winner: found ? 'seeker' : 'hider',
      reason: REASON.GUESS,
      hiddenSpot: state.hiddenSpot,
      probesLeft: state.probesLeft
    };
    history.push({
      round: history.length + 1,
      winner: state.roundResult.winner,
      reason: state.roundResult.reason,
      hiddenSpot: state.hiddenSpot
    });
  }

  function moveGuess(move) {
    var id = move.spotId != null ? String(move.spotId) : '';

    if (state.phase !== PHASE.GUESS && state.phase !== PHASE.SEARCH) {
      reject(CODE.WRONG_PHASE, 'مش وقت التخمين', 'guess');
      return;
    }
    if (!has(spotMap, id)) {
      reject(CODE.BAD_SPOT, 'المكان ده مش من أماكن البيت', 'guess');
      return;
    }

    finish(id === state.hiddenSpot);
    state.lastCode = '';
    state.lastNote = state.found ? 'لقيتوه!' : 'غلط!';
    emit('guess', { ok: true, correct: state.found });
  }

  function moveTimeout() {
    if (state.phase === PHASE.DONE) {
      reject(CODE.WRONG_PHASE, 'الجولة خلصت', 'timeout');
      return;
    }
    if (!state.hiddenSpot) {
      reject(CODE.WRONG_PHASE, 'مفيش جولة شغالة', 'timeout');
      return;
    }

    state.found = false;
    state.reason = REASON.TIMEOUT;
    state.phase = PHASE.DONE;
    state.roundResult = {
      winner: 'hider',
      reason: REASON.TIMEOUT,
      hiddenSpot: state.hiddenSpot,
      probesLeft: state.probesLeft
    };
    history.push({
      round: history.length + 1,
      winner: 'hider',
      reason: REASON.TIMEOUT,
      hiddenSpot: state.hiddenSpot
    });
    state.lastCode = '';
    state.lastNote = 'خلص الوقت!';
    emit('timeout', { ok: true });
  }

  // ==========================================================
  // ١١) نقطة الدخول
  // ==========================================================
  function applyMove(move) {
    if (!move || typeof move !== 'object' || !move.type) {
      reject(CODE.UNKNOWN_MOVE, 'حركة مش معروفة', 'unknown');
      return state;
    }

    switch (String(move.type)) {
      case 'setup':     moveSetup(move); break;
      case 'restart':   moveRestart(); break;
      case 'hide':      moveHide(move); break;
      case 'probe':     moveProbe(move); break;
      case 'guessMode': moveGuessMode(); break;
      case 'guess':     moveGuess(move); break;
      case 'timeout':   moveTimeout(); break;
      default:          reject(CODE.UNKNOWN_MOVE, 'حركة مش معروفة', 'unknown');
    }
    return state;
  }

  // ==========================================================
  // ١٢) init والحالة والسجل
  // ==========================================================
  function init(el, cb) {
    boardEl = el || null;
    onChange = typeof cb === 'function' ? cb : null;
    if (!ids.length) reset();
    emit('init', { ok: true });
    return state;
  }

  function getState() { return state; }

  // سجل الجولات — مرآة للعرض. الحساب الرسمي للنتيجة عند الواجهة.
  function getHistory() {
    return history.slice();
  }

  function tally() {
    var seeker = 0, hider = 0;
    for (var i = 0; i < history.length; i++) {
      if (history[i].winner === 'seeker') seeker++; else hider++;
    }
    return {
      played: history.length,
      seekerWins: seeker,
      hiderWins: hider,
      leader: seeker > hider ? 'seeker' : (hider > seeker ? 'hider' : 'tie')
    };
  }

  function resetHistory() {
    history = [];
  }

  var api = {
    version: '1.0.0',
    PHASE: PHASE,
    STATUS: STATUS,
    REASON: REASON,
    CODE: CODE,
    init: init,
    applyMove: applyMove,
    getState: getState,
    getHistory: getHistory,
    tally: tally,
    resetHistory: resetHistory,
    state: state
  };

  root.HideLogic = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
