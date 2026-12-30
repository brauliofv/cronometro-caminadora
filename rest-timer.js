(function () {
    'use strict';

    /* ==========================================================================
       1. CONSTANTES, ALMACENAMIENTO Y ESTADO
       ========================================================================== */
    const REST_STORAGE_KEY = 'cronometro_descansos_v1';
    const GUIDE_SEEN_KEY = 'app_intro_seen_v1';
    const REST_RING_RADIUS = 108;
    const REST_RING_CIRCUMFERENCE = 2 * Math.PI * REST_RING_RADIUS;

    const DEFAULT_REST_SETTINGS = {
        setRestSec: 60,
        exerciseRestSec: 120,
        warning10sEnabled: true,
        speechEnabled: true,
        vibrateEnabled: true,
        btEnabled: false,
        btMappedKey: null,   // { key, code, keyCode, label }
        voiceEnabled: false,
        cmdSet: 'serie, descanso',
        cmdExercise: 'ejercicio, cambio',
        cmdPlus15: 'más quince, quince',
        cmdSkip: 'saltar, listo',
        cmdPause: 'pausa, pausar, reanudar',
        clapEnabled: false,
        clapThreshold: 0.45,
        clapAction: 'pause'  // 'pause' | 'skip' | 'plus15'
    };

    const BT_DEFAULT_KEYS = new Set([
        'Enter',
        ' ',
        'Spacebar',
        'AudioVolumeUp',
        'VolumeUp',
        'ArrowUp',
        'MediaPlayPause',
        'MediaTrackNext'
    ]);

    const BT_DEFAULT_CODES = new Set([
        'Enter',
        'NumpadEnter',
        'Space',
        'AudioVolumeUp',
        'VolumeUp',
        'ArrowUp',
        'MediaPlayPause',
        'MediaTrackNext'
    ]);

    const BT_DEFAULT_KEYCODES = new Set([13, 24, 32, 38, 176, 179]);

    const VOICE_DEBOUNCE_MS = 1500;
    const CLAP_MIN_WINDOW_MS = 150;
    const CLAP_MAX_WINDOW_MS = 600;
    const CLAP_REARM_MS = 65;
    const CLAP_COOLDOWN_MS = 1200;

    let settings = { ...DEFAULT_REST_SETTINGS };

    // Máquina de estados: 'IDLE' | 'REST_SET' | 'REST_EXERCISE' | 'ALERT' | 'READY'
    let currentMode = 'walk'; // 'walk' | 'rest'
    let state = 'IDLE';
    let lastRestType = 'set'; // 'set' | 'exercise'
    let totalBlockSec = 60;
    let remainingSec = 60;
    let isPaused = false;
    let endTimestamp = 0;
    let lastBeepedSecond = null;
    let rafId = null;
    let intervalId = null;
    let alertTimeoutId = null;

    // Audio / Wake Lock
    let sharedAudioCtx = null;
    let restWakeLock = null;

    // Botón Bluetooth / Mapear
    let isMappingBt = false;
    let btClickTimer = null;
    let btClickCount = 0;
    let btAvailability = null; // null (desconocido / sin API) | true | false
    let btStatusMessage = '';
    let btStatusIsWarn = false;

    // Reconocimiento de voz
    let recognition = null;
    let voiceActive = false;
    let voiceStatus = 'off'; // 'off' | 'listening' | 'error' | 'unsupported'
    let voiceErrorText = '';
    let voiceLastHeard = '';
    let lastVoiceTriggerAt = 0;
    let voiceRestartCount = 0;
    let voiceRestartTimer = null;

    // Doble aplauso / AnalyserNode
    let clapStream = null;
    let clapSource = null;
    let clapAnalyser = null;
    let clapDataArray = null;
    let clapRafId = null;
    let clapStatus = 'off'; // 'off' | 'listening' | 'error' | 'unsupported'
    let clapErrorText = '';
    let clapAbove = false;
    let clapLastReleaseAt = 0;
    let firstClapAt = 0;
    let clapCooldownUntil = 0;

    // Guía animada
    let guideSlideIndex = 0;
    const GUIDE_TOTAL_SLIDES = 5;
    let isTransitioningMode = false;

    /* ==========================================================================
       2. REFERENCIAS DOM
       ========================================================================== */
    const el = {};

    function cacheElements() {
        const ids = [
            'setupView', 'workoutView', 'restView',
            'metaThemeColor', 'toastBox',
            // Switchers
            'modeBtnWalkFromSetup', 'modeBtnRestFromSetup',
            'modeBtnWalkFromRest', 'modeBtnRestFromRest',
            'btnOpenGuideFromSetup', 'btnOpenGuideFromRest',
            'btnOpenRestSettings', 'restTopSwitcher', 'restActiveTopBar',
            'btnRestTopBack', 'btnRestTopSettings', 'btnRestTopGuide',
            // Status strip
            'restStatusBt', 'restStatusBtText',
            'restStatusMic', 'restStatusMicText',
            'restStatusWake', 'restStatusWakeText',
            // Stage
            'restStateLabel', 'restSubHint', 'restClockZone',
            'restRingFill', 'restTimerDisplay', 'restClockCaption',
            // Idle/Ready actions
            'restIdleControls',
            'btnStartRestSet', 'restSetBtnTime',
            'btnStartRestExercise', 'restExerciseBtnTime',
            'restSetQuickPresets', 'restExerciseQuickPresets',
            'btnRestConfigureLink',
            // Active controls
            'restActiveControls',
            'btnRestMinus15', 'btnRestPlus15', 'btnRestReset', 'btnRestSkip',
            'btnRestPauseResume', 'restPauseResumeIcon', 'restPauseResumeText',
            'btnRestSwitchOther', 'restSwitchOtherLabel',
            // Settings Sheet
            'restSettingsSheet', 'btnCloseRestSettings', 'btnDoneRestSettings',
            'restSetPresetRow', 'restSetMinMinus', 'restSetSecInput', 'restSetMinPlus',
            'restSetPreviewLabel',
            'restExPresetRow', 'restExMinMinus', 'restExSecInput', 'restExMinPlus',
            'restExPreviewLabel',
            'restToggleWarn10', 'restToggleSpeech', 'restToggleVibrate', 'btnTestRestAlert',
            // BT
            'restToggleBt', 'restBtPanelBody', 'restBtWarning',
            'restBtCurrentMap', 'btnMapBtKey', 'btnClearBtMap',
            'restBtMappingHint', 'restBtLastKey', 'btnCheckBtSystem',
            // Voice
            'restToggleVoice', 'restVoiceWarning', 'restVoicePanelBody',
            'restVoiceLastHeard', 'restCmdSet', 'restCmdExercise',
            'restCmdPlus15', 'restCmdSkip', 'restCmdPause',
            // Clap
            'restToggleClap', 'restClapWarning', 'restClapPanelBody',
            'restClapMeterFill', 'restClapThresholdLine',
            'restClapSensitivity', 'restClapSensitivityVal', 'restClapActionSelect',
            // Guide inside settings
            'btnGuideBtFromSettings', 'btnGuideMicFromSettings',
            // Guide Modal
            'guideModal', 'guideSlidesWrap', 'guideDotsWrap',
            'btnGuideSkip', 'btnGuidePrev', 'btnGuideNext'
        ];
        ids.forEach((id) => {
            el[id] = document.getElementById(id);
        });
        el.body = document.body;
    }

    const SVG_PAUSE = '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="4" width="4" height="16" rx="1.5"/><rect x="14" y="4" width="4" height="16" rx="1.5"/></svg>';
    const SVG_PLAY = '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 4.75a1.25 1.25 0 011.9-.1l11.5 7.25a1.25 1.25 0 010 2.12L7.9 21.25A1.25 1.25 0 016 20.19V4.75z"/></svg>';

    /* ==========================================================================
       3. UTILIDADES
       ========================================================================== */
    function showToast(msg) {
        window.dispatchEvent(new CustomEvent('app:toast', { detail: msg }));
    }

    function clampInt(val, min, max, fallback) {
        const n = parseInt(val, 10);
        if (Number.isNaN(n)) return fallback;
        return Math.min(max, Math.max(min, n));
    }

    function clampFloat(val, min, max, fallback) {
        const n = parseFloat(val);
        if (Number.isNaN(n)) return fallback;
        return Math.min(max, Math.max(min, n));
    }

    function formatMMSS(sec) {
        const safe = Math.max(0, Math.ceil(sec));
        const m = Math.floor(safe / 60);
        const s = safe % 60;
        return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    }

    function formatShortDur(sec) {
        if (sec % 60 === 0) return `${sec / 60} min`;
        return formatMMSS(sec);
    }

    function normalizePhrase(str) {
        return String(str || '')
            .toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/[^\w\s]/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
    }

    function loadSettings() {
        try {
            const raw = localStorage.getItem(REST_STORAGE_KEY);
            if (raw) {
                const parsed = JSON.parse(raw);
                settings = { ...DEFAULT_REST_SETTINGS, ...parsed };
            }
        } catch (e) {
            settings = { ...DEFAULT_REST_SETTINGS };
        }

        settings.setRestSec = clampInt(settings.setRestSec, 15, 600, 60);
        settings.exerciseRestSec = clampInt(settings.exerciseRestSec, 15, 900, 120);
        settings.clapThreshold = clampFloat(settings.clapThreshold, 0.15, 0.85, 0.45);
        settings.warning10sEnabled = settings.warning10sEnabled !== false;
        settings.speechEnabled = settings.speechEnabled !== false;
        settings.vibrateEnabled = settings.vibrateEnabled !== false;
        settings.btEnabled = Boolean(settings.btEnabled);
        settings.voiceEnabled = Boolean(settings.voiceEnabled);
        settings.clapEnabled = Boolean(settings.clapEnabled);
        if (!['pause', 'skip', 'plus15'].includes(settings.clapAction)) {
            settings.clapAction = 'pause';
        }
        if (settings.btMappedKey && typeof settings.btMappedKey !== 'object') {
            settings.btMappedKey = null;
        }
    }

    function saveSettings() {
        try {
            localStorage.setItem(REST_STORAGE_KEY, JSON.stringify(settings));
        } catch (e) {}
    }

    /* ==========================================================================
       4. AUDIO SINTETIZADO, VOZ (TTS) Y VIBRACIÓN
       ========================================================================== */
    function getAudioCtx() {
        try {
            if (!sharedAudioCtx) {
                const AudioCtx = window.AudioContext || window.webkitAudioContext;
                if (AudioCtx) sharedAudioCtx = new AudioCtx();
            }
            if (sharedAudioCtx && sharedAudioCtx.state === 'suspended') {
                sharedAudioCtx.resume().catch(() => {});
            }
            return sharedAudioCtx;
        } catch (e) {
            return null;
        }
    }

    function playTone(freq, durationSec, delaySec = 0, type = 'sine', volume = 0.34) {
        try {
            const ctx = getAudioCtx();
            if (!ctx) return;
            const start = ctx.currentTime + delaySec;
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = type;
            osc.frequency.setValueAtTime(freq, start);
            gain.gain.setValueAtTime(0.0001, start);
            gain.gain.exponentialRampToValueAtTime(volume, start + 0.015);
            gain.gain.exponentialRampToValueAtTime(0.0001, start + durationSec);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(start);
            osc.stop(start + durationSec + 0.04);
        } catch (e) {}
    }

    function vibrate(pattern) {
        if (!settings.vibrateEnabled) return;
        try {
            if (navigator && typeof navigator.vibrate === 'function') {
                navigator.vibrate(pattern);
            }
        } catch (e) {}
    }

    function speakText(text) {
        if (!settings.speechEnabled) return;
        try {
            if (!('speechSynthesis' in window)) return;
            window.speechSynthesis.cancel();
            const utter = new SpeechSynthesisUtterance(text);
            utter.lang = 'es-MX';
            utter.rate = 1.04;
            utter.pitch = 1.0;
            const voices = window.speechSynthesis.getVoices ? window.speechSynthesis.getVoices() : [];
            const esVoice = voices.find((v) => v.lang && v.lang.toLowerCase().startsWith('es-mx'))
                || voices.find((v) => v.lang && v.lang.toLowerCase().startsWith('es'));
            if (esVoice) utter.voice = esVoice;
            window.speechSynthesis.speak(utter);
        } catch (e) {}
    }

    function playProgressiveBeep(secLeft) {
        if (secLeft === 10) {
            playTone(587.33, 0.14, 0, 'sine', 0.25);
            playTone(587.33, 0.14, 0.20, 'sine', 0.22);
            vibrate([90, 60, 90]);
        } else if (secLeft === 3 || secLeft === 2) {
            playTone(659.25, 0.11, 0, 'sine', 0.26);
            vibrate(55);
        } else if (secLeft === 1) {
            playTone(880, 0.14, 0, 'sine', 0.30);
            vibrate(80);
        }
    }

    function playFinishAlert(restType) {
        if (restType === 'exercise') {
            // Campana más amplia y energética para cambio de ejercicio
            playTone(523.25, 0.22, 0, 'triangle', 0.38);
            playTone(659.25, 0.22, 0.16, 'triangle', 0.38);
            playTone(783.99, 0.28, 0.32, 'triangle', 0.42);
            playTone(1046.5, 0.55, 0.50, 'sine', 0.36);
            vibrate([240, 100, 240, 100, 420]);
            speakText('Siguiente ejercicio');
        } else {
            // Campana limpia para siguiente serie
            playTone(587.33, 0.22, 0, 'sine', 0.38);
            playTone(880.00, 0.42, 0.18, 'sine', 0.40);
            playTone(1174.66, 0.45, 0.36, 'sine', 0.24);
            vibrate([220, 100, 320]);
            speakText('Siguiente serie');
        }
    }

    /* ==========================================================================
       5. SCREEN WAKE LOCK API (EXCLUSIVO DEL MODO DESCANSOS)
       ========================================================================== */
    function updateWakeStatusUI(active) {
        if (!el.restStatusWake) return;
        el.restStatusWake.classList.toggle('is-active', active);
        el.restStatusWakeText.textContent = active ? 'Pantalla activa' : 'Pantalla normal';
    }

    async function requestRestWakeLock() {
        if (currentMode !== 'rest') return;
        try {
            if ('wakeLock' in navigator && navigator.wakeLock) {
                if (restWakeLock) return;
                restWakeLock = await navigator.wakeLock.request('screen');
                updateWakeStatusUI(true);
                restWakeLock.addEventListener('release', () => {
                    restWakeLock = null;
                    updateWakeStatusUI(false);
                });
            }
        } catch (e) {
            updateWakeStatusUI(false);
        }
    }

    function releaseRestWakeLock() {
        try {
            if (restWakeLock) {
                restWakeLock.release().catch(() => {});
                restWakeLock = null;
            }
        } catch (e) {}
        updateWakeStatusUI(false);
    }

    /* ==========================================================================
       6. MÁQUINA DE ESTADOS Y TEMPORIZADOR
       ========================================================================== */
    function stopLoops() {
        if (rafId !== null) {
            cancelAnimationFrame(rafId);
            rafId = null;
        }
        if (intervalId !== null) {
            clearInterval(intervalId);
            intervalId = null;
        }
        if (alertTimeoutId !== null) {
            clearTimeout(alertTimeoutId);
            alertTimeoutId = null;
        }
    }

    function startLoops() {
        if (rafId !== null) cancelAnimationFrame(rafId);
        if (intervalId !== null) clearInterval(intervalId);
        const loop = () => {
            if (state !== 'REST_SET' && state !== 'REST_EXERCISE') return;
            if (isPaused) return;
            tick();
            if (!isPaused && (state === 'REST_SET' || state === 'REST_EXERCISE')) {
                rafId = requestAnimationFrame(loop);
            }
        };
        rafId = requestAnimationFrame(loop);
        intervalId = setInterval(() => {
            if (!isPaused && (state === 'REST_SET' || state === 'REST_EXERCISE')) {
                tick();
            }
        }, 250);
    }

    function setBodyRestTheme() {
        if (currentMode !== 'rest') return;
        let theme = 'rest-idle';
        let meta = '#000000';
        if (state === 'REST_SET') {
            theme = 'rest-set';
            meta = '#052A54';
        } else if (state === 'REST_EXERCISE') {
            theme = 'rest-exercise';
            meta = '#2B1450';
        } else if (state === 'ALERT') {
            theme = 'rest-alert';
            meta = '#064428';
        }
        el.body.className = `theme-${theme}`;
        if (el.metaThemeColor) el.metaThemeColor.setAttribute('content', meta);
    }

    function startRest(type) {
        getAudioCtx();
        stopLoops();
        lastRestType = type === 'exercise' ? 'exercise' : 'set';
        state = lastRestType === 'exercise' ? 'REST_EXERCISE' : 'REST_SET';
        totalBlockSec = lastRestType === 'exercise' ? settings.exerciseRestSec : settings.setRestSec;
        remainingSec = totalBlockSec;
        isPaused = false;
        lastBeepedSecond = null;
        endTimestamp = Date.now() + remainingSec * 1000;
        // Pulso sutil de confirmación táctil/auditiva al iniciar
        playTone(lastRestType === 'exercise' ? 523.25 : 440, 0.08, 0, 'sine', 0.16);
        vibrate(45);
        renderRestUI();
        startLoops();
    }

    function finishRest(silent = false) {
        stopLoops();
        remainingSec = 0;
        isPaused = false;
        if (silent) {
            state = 'READY';
            renderRestUI();
            showToast('Descanso omitido');
            return;
        }
        state = 'ALERT';
        playFinishAlert(lastRestType);
        renderRestUI();
        alertTimeoutId = setTimeout(() => {
            if (state === 'ALERT') {
                state = 'READY';
                renderRestUI();
            }
        }, 3800);
    }

    function togglePauseRest() {
        if (state !== 'REST_SET' && state !== 'REST_EXERCISE') return;
        getAudioCtx();
        if (isPaused) {
            isPaused = false;
            endTimestamp = Date.now() + remainingSec * 1000;
            startLoops();
            showToast('Descanso reanudado');
        } else {
            isPaused = true;
            if (rafId !== null) cancelAnimationFrame(rafId);
            if (intervalId !== null) clearInterval(intervalId);
            rafId = null;
            intervalId = null;
            showToast('Descanso en pausa');
        }
        renderRestUI();
    }

    function adjustRestSeconds(delta) {
        if (state !== 'REST_SET' && state !== 'REST_EXERCISE') return;
        getAudioCtx();
        const nextRemaining = remainingSec + delta;
        if (nextRemaining <= 0) {
            finishRest(true);
            return;
        }
        remainingSec = Math.min(999, nextRemaining);
        if (remainingSec > totalBlockSec) totalBlockSec = remainingSec;
        if (!isPaused) {
            endTimestamp = Date.now() + remainingSec * 1000;
        }
        // Permite repetir aviso progresivo si se vuelve a cruzar 10 s
        if (remainingSec > 10) lastBeepedSecond = null;
        showToast(delta > 0 ? `+${delta} s añadidos` : `${delta} s ajustados`);
        renderRestUI();
    }

    function resetCurrentRest() {
        if (state !== 'REST_SET' && state !== 'REST_EXERCISE') return;
        startRest(lastRestType);
        showToast('Temporizador reiniciado');
    }

    function skipCurrentRest() {
        if (state !== 'REST_SET' && state !== 'REST_EXERCISE') return;
        finishRest(true);
    }

    function dismissAlertToReady() {
        if (state !== 'ALERT') return;
        stopLoops();
        state = 'READY';
        renderRestUI();
    }

    function tick() {
        const msLeft = endTimestamp - Date.now();
        if (msLeft <= 0) {
            finishRest(false);
            return;
        }
        remainingSec = msLeft / 1000;
        const ceilSec = Math.ceil(remainingSec);

        if (settings.warning10sEnabled && ceilSec !== lastBeepedSecond) {
            if (ceilSec === 10 || ceilSec === 3 || ceilSec === 2 || ceilSec === 1) {
                lastBeepedSecond = ceilSec;
                playProgressiveBeep(ceilSec);
            }
        }
        renderRestUI();
    }

    /* ==========================================================================
       7. DISPARADOR 1 · BOTÓN BLUETOOTH / MULTIMEDIA + MAPEO
       ========================================================================== */
    function formatKeyLabel(key, code, keyCode) {
        if (key === ' ' || code === 'Space' || keyCode === 32) return 'Espacio';
        if (key === 'AudioVolumeUp' || code === 'AudioVolumeUp' || code === 'VolumeUp' || keyCode === 24) return 'Volumen +';
        if (key === 'AudioVolumeDown' || code === 'AudioVolumeDown' || code === 'VolumeDown' || keyCode === 25) return 'Volumen −';
        if (key === 'ArrowUp' || keyCode === 38) return 'Flecha ↑';
        if (key === 'ArrowDown' || keyCode === 40) return 'Flecha ↓';
        if (key === 'Enter' || code === 'NumpadEnter' || keyCode === 13) return 'Enter';
        if (key === 'MediaPlayPause' || keyCode === 179) return 'Play / Pausa';
        if (key === 'MediaTrackNext' || keyCode === 176) return 'Siguiente';
        if (key === 'MediaTrackPrevious' || keyCode === 177) return 'Anterior';
        if (key && key !== 'Unidentified') return key;
        if (code) return code;
        if (keyCode) return `Código ${keyCode}`;
        return 'Tecla';
    }

    function isBtKeyMatch(e) {
        const kc = e.keyCode || e.which || 0;
        if (settings.btMappedKey) {
            return (
                (settings.btMappedKey.code && e.code && e.code === settings.btMappedKey.code) ||
                (settings.btMappedKey.key && e.key && e.key !== 'Unidentified' && e.key === settings.btMappedKey.key) ||
                (settings.btMappedKey.keyCode && kc && kc === settings.btMappedKey.keyCode)
            );
        }
        return (
            (e.key && e.key !== 'Unidentified' && BT_DEFAULT_KEYS.has(e.key)) ||
            (e.code && BT_DEFAULT_CODES.has(e.code)) ||
            (kc && BT_DEFAULT_KEYCODES.has(kc))
        );
    }

    async function checkBluetoothAvailability(notifyIfUnavailable = false) {
        const hasWebBt = Boolean(navigator.bluetooth);
        if (hasWebBt && typeof navigator.bluetooth.getAvailability === 'function') {
            try {
                const available = await Promise.race([
                    navigator.bluetooth.getAvailability(),
                    new Promise((resolve) => setTimeout(() => resolve('timeout'), 1500))
                ]);
                if (available === 'timeout') {
                    btAvailability = null;
                    btStatusMessage = 'No se recibió respuesta del estado Bluetooth. Si el control no responde, verifica que el Bluetooth esté encendido en los Ajustes del móvil.';
                    btStatusIsWarn = true;
                } else {
                    btAvailability = available;
                    if (!available) {
                        btStatusMessage = 'No se detecta Bluetooth encendido o disponible. Enciéndelo en los Ajustes de tu teléfono o pulsa "Verificar / Encender Bluetooth".';
                        btStatusIsWarn = true;
                        if (notifyIfUnavailable) showToast('Bluetooth apagado o no disponible');
                    } else {
                        btStatusMessage = 'Bluetooth disponible. Si tu botón aún no responde, vincúlalo en los Ajustes del móvil y luego usa "Mapear botón".';
                        btStatusIsWarn = false;
                    }
                }
            } catch (e) {
                btAvailability = null;
                btStatusMessage = 'No se pudo consultar el estado del Bluetooth. Asegúrate de tenerlo encendido y el control emparejado.';
                btStatusIsWarn = true;
            }
        } else {
            btAvailability = null;
            btStatusMessage = 'Este navegador no informa si el Bluetooth está encendido. Enciéndelo manualmente en los Ajustes del móvil; los botones HID funcionan como teclado o control multimedia.';
            btStatusIsWarn = true;
        }
        updateBtPanelUI();
        updateStatusStrip();
    }

    async function promptSystemBluetooth() {
        if (!navigator.bluetooth || typeof navigator.bluetooth.requestDevice !== 'function') {
            showToast('Abre Ajustes del móvil para encender Bluetooth');
            return;
        }
        try {
            const device = await navigator.bluetooth.requestDevice({ acceptAllDevices: true });
            btAvailability = true;
            btStatusIsWarn = false;
            const devName = device && device.name ? device.name : 'dispositivo Bluetooth';
            btStatusMessage = `Detectado: ${devName}. Para usarlo como disparador de teclas, asegúrate de que esté emparejado en los Ajustes del móvil y pulsa "Mapear botón".`;
            showToast(`Bluetooth activo: ${devName}`);
        } catch (err) {
            const name = err && err.name ? err.name : '';
            if (name === 'NotFoundError') {
                // El usuario cerró el selector de Chrome tras verificar Bluetooth
                await checkBluetoothAvailability(false);
                showToast('Búsqueda cancelada');
            } else {
                btAvailability = false;
                btStatusIsWarn = true;
                btStatusMessage = 'No se pudo abrir Bluetooth (puede estar apagado o bloqueado). Enciéndelo en los Ajustes de Android y vuelve a intentar.';
                showToast('Enciende el Bluetooth en tu dispositivo');
            }
        }
        updateBtPanelUI();
        updateStatusStrip();
    }

    function updateBtPanelUI() {
        if (!el.restToggleBt) return;
        el.restToggleBt.setAttribute('aria-checked', String(settings.btEnabled));
        if (el.restBtPanelBody) {
            el.restBtPanelBody.classList.toggle('hidden', !settings.btEnabled);
        }

        if (el.btnCheckBtSystem) {
            const canPrompt = Boolean(navigator.bluetooth && typeof navigator.bluetooth.requestDevice === 'function');
            el.btnCheckBtSystem.classList.toggle('hidden', !canPrompt);
        }

        if (el.restBtWarning) {
            if (settings.btEnabled && btStatusMessage) {
                el.restBtWarning.textContent = btStatusMessage;
                el.restBtWarning.classList.toggle('hidden', false);
                el.restBtWarning.classList.toggle('inline-hint-text', !btStatusIsWarn);
                el.restBtWarning.classList.toggle('inline-warn-box', btStatusIsWarn);
            } else {
                el.restBtWarning.classList.add('hidden');
            }
        }

        if (el.restBtCurrentMap && el.btnClearBtMap) {
            if (settings.btMappedKey) {
                el.restBtCurrentMap.textContent = `Botón asignado: ${settings.btMappedKey.label}`;
                el.btnClearBtMap.classList.remove('hidden');
            } else {
                el.restBtCurrentMap.textContent = 'Teclas activas: Enter, Espacio, Vol+, Play/Pausa';
                el.btnClearBtMap.classList.add('hidden');
            }
        }
    }

    function executeBtSinglePress() {
        if (state === 'IDLE' || state === 'READY') {
            startRest('set');
        } else if (state === 'ALERT') {
            dismissAlertToReady();
        } else {
            togglePauseRest();
        }
    }

    function executeBtDoublePress() {
        if (state === 'IDLE' || state === 'READY' || state === 'ALERT') {
            startRest('exercise');
        } else {
            skipCurrentRest();
        }
    }

    function handleBtTriggerPulse() {
        btClickCount += 1;
        if (btClickTimer) clearTimeout(btClickTimer);
        btClickTimer = setTimeout(() => {
            const count = btClickCount;
            btClickCount = 0;
            btClickTimer = null;
            if (count >= 2) {
                executeBtDoublePress();
            } else {
                executeBtSinglePress();
            }
        }, 310);
    }

    function startBtMapping() {
        isMappingBt = true;
        el.btnMapBtKey.textContent = 'Esperando botón…';
        el.btnMapBtKey.classList.add('is-mapping');
        el.restBtMappingHint.classList.remove('hidden');
        showToast('Presiona ahora tu botón Bluetooth');
    }

    function cancelBtMapping() {
        isMappingBt = false;
        el.btnMapBtKey.textContent = 'Mapear botón';
        el.btnMapBtKey.classList.remove('is-mapping');
        el.restBtMappingHint.classList.add('hidden');
    }

    function handleKeydown(e) {
        if (currentMode !== 'rest') return;

        const kc = e.keyCode || e.which || 0;
        const label = formatKeyLabel(e.key, e.code, kc);

        // Modo captura de tecla para mapear botón Bluetooth físico
        if (isMappingBt) {
            if (e.key === 'Escape') {
                cancelBtMapping();
                return;
            }
            e.preventDefault();
            e.stopPropagation();
            settings.btMappedKey = { key: e.key, code: e.code, keyCode: kc, label };
            settings.btEnabled = true;
            saveSettings();
            cancelBtMapping();
            if (el.restBtLastKey) {
                el.restBtLastKey.textContent = `Última pulsación recibida: ${label}${kc ? ` (código ${kc})` : ''}`;
            }
            renderSettingsSheet();
            updateStatusStrip();
            showToast(`Botón asignado: ${label}`);
            return;
        }

        // No interceptar teclas mientras el usuario edita un campo o navega modales
        const tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : '';
        if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
        if (!el.guideModal.classList.contains('hidden')) {
            if (e.key === 'Escape') closeGuideModal();
            return;
        }
        if (!el.restSettingsSheet.classList.contains('hidden')) {
            if (e.key === 'Escape') {
                closeRestSettings();
                return;
            }
            // Diagnóstico en vivo dentro de Ajustes para confirmar si el control llega al navegador
            if (settings.btEnabled && el.restBtLastKey) {
                const matched = isBtKeyMatch(e) ? ' · ✓ coincide' : '';
                el.restBtLastKey.textContent = `Pulsación recibida: ${label}${kc ? ` (código ${kc})` : ''}${matched}`;
            }
            return;
        }

        if (!settings.btEnabled) return;
        if (isBtKeyMatch(e)) {
            e.preventDefault();
            getAudioCtx();
            handleBtTriggerPulse();
        }
    }

    // Puente para controles MediaSession cuando el modo activo es Descansos
    window.__restTimerHandleMediaAction = function (action) {
        if (currentMode !== 'rest' || !settings.btEnabled) return;
        getAudioCtx();
        if (action === 'play' || action === 'pause') {
            executeBtSinglePress();
        } else if (action === 'nexttrack') {
            executeBtDoublePress();
        } else if (action === 'previoustrack') {
            if (state === 'REST_SET' || state === 'REST_EXERCISE') {
                resetCurrentRest();
            } else {
                startRest('set');
            }
        }
    };

    /* ==========================================================================
       8. DISPARADOR 2 · RECONOCIMIENTO DE VOZ (SpeechRecognition es-MX)
       ========================================================================== */
    function getSpeechRecognitionCtor() {
        return window.SpeechRecognition || window.webkitSpeechRecognition || null;
    }

    function matchesAnyCommand(normalizedTranscript, commaList) {
        const items = String(commaList || '')
            .split(',')
            .map((s) => normalizePhrase(s))
            .filter(Boolean);
        return items.some((cmd) => normalizedTranscript.includes(cmd));
    }

    function processVoiceTranscript(rawTranscript) {
        const text = normalizePhrase(rawTranscript);
        if (!text) return;

        voiceLastHeard = rawTranscript.trim();
        if (el.restVoiceLastHeard) {
            el.restVoiceLastHeard.textContent = `Último escuchado: "${voiceLastHeard}"`;
        }

        const now = Date.now();
        if (now - lastVoiceTriggerAt < VOICE_DEBOUNCE_MS) return;

        // Prioridad clara: comandos más específicos primero
        if (matchesAnyCommand(text, settings.cmdPlus15)) {
            if (state === 'REST_SET' || state === 'REST_EXERCISE') {
                lastVoiceTriggerAt = now;
                adjustRestSeconds(15);
            }
            return;
        }
        if (matchesAnyCommand(text, settings.cmdSkip)) {
            if (state === 'REST_SET' || state === 'REST_EXERCISE') {
                lastVoiceTriggerAt = now;
                skipCurrentRest();
            } else if (state === 'ALERT') {
                lastVoiceTriggerAt = now;
                dismissAlertToReady();
            }
            return;
        }
        if (matchesAnyCommand(text, settings.cmdPause)) {
            if (state === 'REST_SET' || state === 'REST_EXERCISE') {
                lastVoiceTriggerAt = now;
                togglePauseRest();
            }
            return;
        }
        if (matchesAnyCommand(text, settings.cmdExercise)) {
            lastVoiceTriggerAt = now;
            startRest('exercise');
            showToast('Voz: descanso entre ejercicios');
            return;
        }
        if (matchesAnyCommand(text, settings.cmdSet)) {
            lastVoiceTriggerAt = now;
            startRest('set');
            showToast('Voz: descanso entre series');
        }
    }

    function startVoiceRecognition() {
        stopVoiceRecognition();
        if (!settings.voiceEnabled || currentMode !== 'rest') {
            voiceStatus = 'off';
            voiceErrorText = '';
            updateStatusStrip();
            updateVoiceUI();
            return;
        }

        const Ctor = getSpeechRecognitionCtor();
        if (!Ctor) {
            settings.voiceEnabled = false;
            saveSettings();
            voiceStatus = 'unsupported';
            voiceErrorText = 'Tu navegador no soporta reconocimiento de voz. Sigue usando Bluetooth o toque.';
            updateStatusStrip();
            updateVoiceUI();
            showToast('Voz no compatible en este navegador');
            return;
        }

        try {
            recognition = new Ctor();
            recognition.lang = 'es-MX';
            recognition.continuous = true;
            recognition.interimResults = true;
            recognition.maxAlternatives = 1;

            recognition.onstart = () => {
                voiceActive = true;
                voiceStatus = 'listening';
                voiceErrorText = '';
                voiceRestartCount = 0;
                updateStatusStrip();
                updateVoiceUI();
            };

            recognition.onresult = (event) => {
                for (let i = event.resultIndex; i < event.results.length; i++) {
                    const res = event.results[i];
                    if (res && res[0] && res[0].transcript) {
                        processVoiceTranscript(res[0].transcript);
                    }
                }
            };

            recognition.onerror = (event) => {
                const err = event && event.error ? event.error : 'error';
                if (err === 'no-speech') return;
                if (err === 'not-allowed' || err === 'service-not-allowed' || err === 'audio-capture') {
                    settings.voiceEnabled = false;
                    saveSettings();
                    voiceActive = false;
                    voiceStatus = 'error';
                    voiceErrorText = err === 'audio-capture'
                        ? 'No se detectó un micrófono disponible.'
                        : 'Permiso de micrófono denegado. Usa Bluetooth o controles táctiles.';
                    stopVoiceRecognition(true);
                    updateStatusStrip();
                    updateVoiceUI();
                    showToast('Micrófono desactivado: sin permiso');
                    return;
                }
                if (err === 'network') {
                    voiceErrorText = 'El reconocimiento de voz requiere soporte local del dispositivo o conexión.';
                    voiceStatus = 'error';
                    updateStatusStrip();
                    updateVoiceUI();
                }
            };

            recognition.onend = () => {
                voiceActive = false;
                if (settings.voiceEnabled && currentMode === 'rest' && voiceStatus !== 'error') {
                    if (voiceRestartCount < 4) {
                        voiceRestartCount += 1;
                        voiceRestartTimer = setTimeout(() => {
                            if (settings.voiceEnabled && currentMode === 'rest') {
                                try {
                                    recognition && recognition.start();
                                } catch (e) {}
                            }
                        }, 450 * voiceRestartCount);
                    } else {
                        voiceStatus = 'error';
                        voiceErrorText = 'La escucha de voz se detuvo. Actívala de nuevo si deseas reanudarla.';
                        settings.voiceEnabled = false;
                        saveSettings();
                    }
                }
                updateStatusStrip();
                updateVoiceUI();
            };

            recognition.start();
        } catch (e) {
            settings.voiceEnabled = false;
            saveSettings();
            voiceStatus = 'error';
            voiceErrorText = 'No fue posible iniciar el reconocimiento de voz en este navegador.';
            updateStatusStrip();
            updateVoiceUI();
        }
    }

    function stopVoiceRecognition(keepErrorState = false) {
        if (voiceRestartTimer) {
            clearTimeout(voiceRestartTimer);
            voiceRestartTimer = null;
        }
        if (recognition) {
            try {
                recognition.onend = null;
                recognition.onerror = null;
                recognition.onresult = null;
                recognition.stop();
            } catch (e) {}
            recognition = null;
        }
        voiceActive = false;
        if (!keepErrorState) {
            voiceStatus = 'off';
            voiceErrorText = '';
        }
    }

    function updateVoiceUI() {
        if (!el.restToggleVoice) return;
        el.restToggleVoice.setAttribute('aria-checked', String(settings.voiceEnabled));
        el.restVoicePanelBody.classList.toggle('hidden', !settings.voiceEnabled);
        if (voiceErrorText) {
            el.restVoiceWarning.textContent = voiceErrorText;
            el.restVoiceWarning.classList.remove('hidden');
        } else {
            el.restVoiceWarning.classList.add('hidden');
        }
    }

    /* ==========================================================================
       9. DISPARADOR 3 · DOBLE APLAUSO / PICO DE AUDIO (AnalyserNode)
       ========================================================================== */
    function triggerDoubleClapAction() {
        vibrate(60);
        if (state === 'IDLE' || state === 'READY') {
            startRest('set');
            showToast('Doble aplauso: descanso iniciado');
            return;
        }
        if (state === 'ALERT') {
            dismissAlertToReady();
            return;
        }
        if (settings.clapAction === 'skip') {
            skipCurrentRest();
            showToast('Doble aplauso: descanso omitido');
        } else if (settings.clapAction === 'plus15') {
            adjustRestSeconds(15);
        } else {
            togglePauseRest();
        }
    }

    function sampleClapLevel() {
        if (!clapAnalyser || !clapDataArray) return;
        clapAnalyser.getByteTimeDomainData(clapDataArray);

        let peak = 0;
        for (let i = 0; i < clapDataArray.length; i++) {
            const dev = Math.abs((clapDataArray[i] - 128) / 128);
            if (dev > peak) peak = dev;
        }

        // Actualizar medidor visual de nivel en tiempo real
        if (el.restClapMeterFill) {
            const pct = Math.min(100, Math.round(peak * 100));
            el.restClapMeterFill.style.width = `${pct}%`;
            el.restClapMeterFill.classList.toggle('is-peak', peak >= settings.clapThreshold);
        }

        const now = performance.now();
        if (now >= clapCooldownUntil) {
            if (peak >= settings.clapThreshold) {
                if (!clapAbove && now - clapLastReleaseAt >= CLAP_REARM_MS) {
                    clapAbove = true;
                    const delta = firstClapAt > 0 ? now - firstClapAt : 0;
                    if (firstClapAt > 0 && delta >= CLAP_MIN_WINDOW_MS && delta <= CLAP_MAX_WINDOW_MS) {
                        // ¡Doble aplauso detectado!
                        firstClapAt = 0;
                        clapCooldownUntil = now + CLAP_COOLDOWN_MS;
                        triggerDoubleClapAction();
                    } else {
                        firstClapAt = now;
                    }
                }
            } else if (clapAbove) {
                clapAbove = false;
                clapLastReleaseAt = now;
            }

            if (firstClapAt > 0 && now - firstClapAt > CLAP_MAX_WINDOW_MS) {
                firstClapAt = 0;
            }
        }

        clapRafId = requestAnimationFrame(sampleClapLevel);
    }

    async function startClapDetection() {
        stopClapDetection();
        if (!settings.clapEnabled || currentMode !== 'rest') {
            clapStatus = 'off';
            clapErrorText = '';
            updateStatusStrip();
            updateClapUI();
            return;
        }

        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            settings.clapEnabled = false;
            saveSettings();
            clapStatus = 'unsupported';
            clapErrorText = 'Tu navegador no permite acceso al micrófono para detectar aplausos.';
            updateStatusStrip();
            updateClapUI();
            return;
        }

        try {
            const ctx = getAudioCtx();
            if (!ctx) throw new Error('no-audiocontext');

            let stream;
            try {
                stream = await navigator.mediaDevices.getUserMedia({
                    audio: {
                        echoCancellation: false,
                        noiseSuppression: false,
                        autoGainControl: false
                    }
                });
            } catch (constraintErr) {
                stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            }

            // Si el usuario desactivó o salió de Descansos mientras se pedía permiso
            if (!settings.clapEnabled || currentMode !== 'rest') {
                stream.getTracks().forEach((t) => t.stop());
                return;
            }

            clapStream = stream;
            clapSource = ctx.createMediaStreamSource(stream);
            clapAnalyser = ctx.createAnalyser();
            clapAnalyser.fftSize = 512;
            clapAnalyser.smoothingTimeConstant = 0.12;
            clapDataArray = new Uint8Array(clapAnalyser.fftSize);
            clapSource.connect(clapAnalyser);

            clapStatus = 'listening';
            clapErrorText = '';
            firstClapAt = 0;
            clapAbove = false;
            updateStatusStrip();
            updateClapUI();

            clapRafId = requestAnimationFrame(sampleClapLevel);
        } catch (err) {
            settings.clapEnabled = false;
            saveSettings();
            clapStatus = 'error';
            clapErrorText = 'Permiso de micrófono denegado o no disponible. Sigue usando Bluetooth o toque.';
            updateStatusStrip();
            updateClapUI();
            showToast('Aplauso desactivado: sin micrófono');
        }
    }

    function stopClapDetection(keepErrorState = false) {
        if (clapRafId !== null) {
            cancelAnimationFrame(clapRafId);
            clapRafId = null;
        }
        if (clapSource) {
            try { clapSource.disconnect(); } catch (e) {}
            clapSource = null;
        }
        if (clapStream) {
            try {
                clapStream.getTracks().forEach((t) => t.stop());
            } catch (e) {}
            clapStream = null;
        }
        clapAnalyser = null;
        clapDataArray = null;
        firstClapAt = 0;
        clapAbove = false;
        if (el.restClapMeterFill) {
            el.restClapMeterFill.style.width = '0%';
            el.restClapMeterFill.classList.remove('is-peak');
        }
        if (!keepErrorState) {
            clapStatus = 'off';
            clapErrorText = '';
        }
    }

    function updateClapUI() {
        if (!el.restToggleClap) return;
        el.restToggleClap.setAttribute('aria-checked', String(settings.clapEnabled));
        el.restClapPanelBody.classList.toggle('hidden', !settings.clapEnabled);
        const pct = Math.round(settings.clapThreshold * 100);
        el.restClapSensitivity.value = String(pct);
        el.restClapSensitivityVal.textContent = `${pct}%`;
        el.restClapThresholdLine.style.left = `${pct}%`;
        el.restClapActionSelect.value = settings.clapAction;
        if (clapErrorText) {
            el.restClapWarning.textContent = clapErrorText;
            el.restClapWarning.classList.remove('hidden');
        } else {
            el.restClapWarning.classList.add('hidden');
        }
    }

    /* ==========================================================================
       10. RENDERIZADO DE UI Y STATUS STRIP
       ========================================================================== */
    function updateStatusStrip() {
        // Bluetooth
        if (!settings.btEnabled) {
            el.restStatusBt.classList.remove('is-active', 'is-warn');
            el.restStatusBtText.textContent = 'BT off';
        } else if (btAvailability === false) {
            el.restStatusBt.classList.remove('is-active');
            el.restStatusBt.classList.add('is-warn');
            el.restStatusBtText.textContent = 'BT apagado';
        } else {
            el.restStatusBt.classList.remove('is-warn');
            el.restStatusBt.classList.add('is-active');
            const label = settings.btMappedKey ? settings.btMappedKey.label : 'listo';
            el.restStatusBtText.textContent = `BT ${label}`;
        }

        // Micrófono (Voz / Aplauso)
        const vOn = voiceStatus === 'listening';
        const cOn = clapStatus === 'listening';
        const anyErr = voiceStatus === 'error' || clapStatus === 'error' || voiceStatus === 'unsupported' || clapStatus === 'unsupported';
        el.restStatusMic.classList.toggle('is-active', vOn || cOn);
        el.restStatusMic.classList.toggle('is-warn', !vOn && !cOn && anyErr);
        if (vOn && cOn) {
            el.restStatusMicText.textContent = 'Voz + Aplauso';
        } else if (vOn) {
            el.restStatusMicText.textContent = 'Voz activa';
        } else if (cOn) {
            el.restStatusMicText.textContent = 'Aplauso activo';
        } else if (anyErr) {
            el.restStatusMicText.textContent = 'Mic sin acceso';
        } else {
            el.restStatusMicText.textContent = 'Mic off';
        }
    }

    function renderQuickPresets(container, currentSec, presets, type) {
        if (!container) return;
        container.querySelectorAll('.rest-mini-chip').forEach((btn) => {
            const sec = parseInt(btn.getAttribute('data-sec'), 10);
            btn.classList.toggle('active', sec === currentSec);
            btn.setAttribute('data-type', type);
        });
    }

    function renderRestUI() {
        setBodyRestTheme();

        const isIdleOrReady = state === 'IDLE' || state === 'READY';
        const isActive = state === 'REST_SET' || state === 'REST_EXERCISE';
        const isAlert = state === 'ALERT';

        el.restTopSwitcher.classList.toggle('hidden', isActive);
        el.restActiveTopBar.classList.toggle('hidden', !isActive);
        el.restIdleControls.classList.toggle('hidden', !isIdleOrReady);
        el.restActiveControls.classList.toggle('hidden', !isActive);
        el.restClockZone.classList.toggle('is-alert', isAlert);

        el.restSetBtnTime.textContent = formatShortDur(settings.setRestSec);
        el.restExerciseBtnTime.textContent = formatShortDur(settings.exerciseRestSec);
        renderQuickPresets(el.restSetQuickPresets, settings.setRestSec, [60, 120], 'set');
        renderQuickPresets(el.restExerciseQuickPresets, settings.exerciseRestSec, [120, 180], 'exercise');

        if (state === 'IDLE') {
            el.restStateLabel.textContent = 'LISTO PARA DESCANSAR';
            el.restSubHint.textContent = 'Elige serie o ejercicio, o pulsa tu disparador';
            el.restTimerDisplay.textContent = formatMMSS(settings.setRestSec);
            el.restClockCaption.textContent = 'Toque para iniciar serie';
            el.restRingFill.style.strokeDashoffset = '0';
        } else if (state === 'READY') {
            el.restStateLabel.textContent = 'LISTO · SIGUIENTE TURNO';
            el.restSubHint.textContent = 'Pulsa para comenzar tu próximo descanso';
            el.restTimerDisplay.textContent = formatMMSS(lastRestType === 'exercise' ? settings.exerciseRestSec : settings.setRestSec);
            el.restClockCaption.textContent = 'Toque para iniciar serie';
            el.restRingFill.style.strokeDashoffset = '0';
        } else if (state === 'REST_SET' || state === 'REST_EXERCISE') {
            const isSet = state === 'REST_SET';
            const label = isSet ? 'DESCANSO ENTRE SERIES' : 'DESCANSO ENTRE EJERCICIOS';
            el.restStateLabel.textContent = isPaused ? `PAUSADO · ${label}` : label;
            el.restSubHint.textContent = isPaused
                ? 'Toca el reloj o pulsa tu disparador para continuar'
                : (isSet ? 'Recupera el aliento para la próxima serie' : 'Prepárate para cambiar de ejercicio');
            el.restTimerDisplay.textContent = formatMMSS(remainingSec);
            el.restClockCaption.textContent = isPaused ? 'Toque para reanudar' : 'Toque para pausar';

            const frac = totalBlockSec > 0 ? Math.max(0, Math.min(1, remainingSec / totalBlockSec)) : 0;
            el.restRingFill.style.strokeDashoffset = (REST_RING_CIRCUMFERENCE * (1 - frac)).toFixed(2);

            el.restPauseResumeIcon.innerHTML = isPaused ? SVG_PLAY : SVG_PAUSE;
            el.restPauseResumeText.textContent = isPaused ? 'Reanudar' : 'Pausar';
            el.restSwitchOtherLabel.textContent = isSet
                ? `Cambiar a ejercicio (${formatShortDur(settings.exerciseRestSec)})`
                : `Cambiar a serie (${formatShortDur(settings.setRestSec)})`;
        } else if (state === 'ALERT') {
            const isEx = lastRestType === 'exercise';
            el.restStateLabel.textContent = isEx ? '¡SIGUIENTE EJERCICIO!' : '¡SIGUIENTE SERIE!';
            el.restSubHint.textContent = 'Descanso completado · Toca para continuar';
            el.restTimerDisplay.textContent = '00:00';
            el.restClockCaption.textContent = 'Listo';
            el.restRingFill.style.strokeDashoffset = '0';
        }

        const isLast10 = isActive && !isPaused && Math.ceil(remainingSec) <= 10 && Math.ceil(remainingSec) > 0;
        el.restClockZone.classList.toggle('is-warning-10', isLast10);

        updateStatusStrip();
    }

    function renderSettingsSheet() {
        el.restSetSecInput.value = String(settings.setRestSec);
        el.restSetPreviewLabel.textContent = formatShortDur(settings.setRestSec);
        el.restSetPresetRow.querySelectorAll('.preset-btn').forEach((btn) => {
            btn.classList.toggle('active', parseInt(btn.getAttribute('data-sec'), 10) === settings.setRestSec);
        });

        el.restExSecInput.value = String(settings.exerciseRestSec);
        el.restExPreviewLabel.textContent = formatShortDur(settings.exerciseRestSec);
        el.restExPresetRow.querySelectorAll('.preset-btn').forEach((btn) => {
            btn.classList.toggle('active', parseInt(btn.getAttribute('data-sec'), 10) === settings.exerciseRestSec);
        });

        el.restToggleWarn10.setAttribute('aria-checked', String(settings.warning10sEnabled));
        el.restToggleSpeech.setAttribute('aria-checked', String(settings.speechEnabled));
        el.restToggleVibrate.setAttribute('aria-checked', String(settings.vibrateEnabled));
        updateBtPanelUI();

        el.restCmdSet.value = settings.cmdSet;
        el.restCmdExercise.value = settings.cmdExercise;
        el.restCmdPlus15.value = settings.cmdPlus15;
        el.restCmdSkip.value = settings.cmdSkip;
        el.restCmdPause.value = settings.cmdPause;

        updateVoiceUI();
        updateClapUI();
    }

    function openRestSettings() {
        renderSettingsSheet();
        el.restSettingsSheet.classList.remove('hidden');
    }

    function closeRestSettings() {
        if (isMappingBt) cancelBtMapping();
        // Guardar cambios en los inputs de comandos de voz al cerrar
        settings.cmdSet = el.restCmdSet.value.trim() || DEFAULT_REST_SETTINGS.cmdSet;
        settings.cmdExercise = el.restCmdExercise.value.trim() || DEFAULT_REST_SETTINGS.cmdExercise;
        settings.cmdPlus15 = el.restCmdPlus15.value.trim() || DEFAULT_REST_SETTINGS.cmdPlus15;
        settings.cmdSkip = el.restCmdSkip.value.trim() || DEFAULT_REST_SETTINGS.cmdSkip;
        settings.cmdPause = el.restCmdPause.value.trim() || DEFAULT_REST_SETTINGS.cmdPause;
        settings.setRestSec = clampInt(el.restSetSecInput.value, 15, 600, settings.setRestSec);
        settings.exerciseRestSec = clampInt(el.restExSecInput.value, 15, 900, settings.exerciseRestSec);
        saveSettings();
        el.restSettingsSheet.classList.add('hidden');
        renderRestUI();
    }

    /* ==========================================================================
       11. CAMBIO DE MODO (CAMINADORA <-> DESCANSOS)
       ========================================================================== */
    function clearViewTransitionClasses(node) {
        if (!node) return;
        node.classList.remove('view-exit-left', 'view-exit-right', 'view-enter-from-right', 'view-enter-from-left');
    }

    function switchAppMode(mode) {
        if (mode === currentMode || isTransitioningMode) return;
        const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const goingToRest = mode === 'rest';
        const outgoingEl = goingToRest ? el.setupView : el.restView;
        const incomingEl = goingToRest ? el.restView : el.setupView;

        const commitSwap = () => {
            currentMode = mode;
            window.__activeAppMode = mode;

            clearViewTransitionClasses(outgoingEl);
            clearViewTransitionClasses(incomingEl);

            if (goingToRest) {
                el.setupView.classList.add('hidden');
                el.workoutView.classList.add('hidden');
                el.restView.classList.remove('hidden');
                requestRestWakeLock();
                renderRestUI();
                if (settings.voiceEnabled) startVoiceRecognition();
                if (settings.clapEnabled) startClapDetection();
            } else {
                stopLoops();
                isPaused = false;
                state = 'IDLE';
                stopVoiceRecognition();
                stopClapDetection();
                releaseRestWakeLock();
                if (isMappingBt) cancelBtMapping();
                el.restSettingsSheet.classList.add('hidden');
                el.restView.classList.add('hidden');
                el.setupView.classList.remove('hidden');
                el.body.className = 'theme-setup';
                if (el.metaThemeColor) el.metaThemeColor.setAttribute('content', '#000000');
            }

            if (!reducedMotion) {
                const enterCls = goingToRest ? 'view-enter-from-right' : 'view-enter-from-left';
                incomingEl.classList.add(enterCls);
                setTimeout(() => {
                    incomingEl.classList.remove(enterCls);
                    isTransitioningMode = false;
                }, 310);
            } else {
                isTransitioningMode = false;
            }
        };

        if (reducedMotion) {
            commitSwap();
            return;
        }

        isTransitioningMode = true;
        clearViewTransitionClasses(outgoingEl);
        outgoingEl.classList.add(goingToRest ? 'view-exit-left' : 'view-exit-right');
        setTimeout(commitSwap, 140);
    }

    /* ==========================================================================
       12. GUÍA ANIMADA INTERACTIVA (INTRO + BT + MICRÓFONO)
       ========================================================================== */
    function renderGuideSlide() {
        const slides = el.guideSlidesWrap.querySelectorAll('.guide-slide');
        slides.forEach((s, idx) => {
            s.classList.toggle('active', idx === guideSlideIndex);
        });
        const dots = el.guideDotsWrap.querySelectorAll('.guide-dot');
        dots.forEach((d, idx) => {
            d.classList.toggle('active', idx === guideSlideIndex);
        });
        el.btnGuidePrev.disabled = guideSlideIndex === 0;
        el.btnGuidePrev.style.visibility = guideSlideIndex === 0 ? 'hidden' : 'visible';
        el.btnGuideNext.textContent = guideSlideIndex === GUIDE_TOTAL_SLIDES - 1 ? 'Empezar' : 'Siguiente';
    }

    function openGuideModal(startSlide = 0) {
        guideSlideIndex = clampInt(startSlide, 0, GUIDE_TOTAL_SLIDES - 1, 0);
        renderGuideSlide();
        el.guideModal.classList.remove('hidden');
    }

    function closeGuideModal() {
        el.guideModal.classList.add('hidden');
        try {
            localStorage.setItem(GUIDE_SEEN_KEY, '1');
        } catch (e) {}
    }

    window.openAppGuide = openGuideModal;

    /* ==========================================================================
       13. ENLACE DE EVENTOS
       ========================================================================== */
    function bindEvents() {
        // Cambio de modo (pestañas)
        el.modeBtnRestFromSetup.addEventListener('click', () => {
            getAudioCtx();
            switchAppMode('rest');
        });
        el.modeBtnWalkFromRest.addEventListener('click', () => switchAppMode('walk'));
        el.btnRestTopBack.addEventListener('click', () => {
            if (state === 'REST_SET' || state === 'REST_EXERCISE') {
                stopLoops();
                state = 'IDLE';
                isPaused = false;
                renderRestUI();
            } else {
                switchAppMode('walk');
            }
        });

        // Guía animada
        el.btnOpenGuideFromSetup.addEventListener('click', () => openGuideModal(0));
        el.btnOpenGuideFromRest.addEventListener('click', () => openGuideModal(2));
        el.btnRestTopGuide.addEventListener('click', () => openGuideModal(2));
        el.btnGuideBtFromSettings.addEventListener('click', () => {
            closeRestSettings();
            openGuideModal(3);
        });
        el.btnGuideMicFromSettings.addEventListener('click', () => {
            closeRestSettings();
            openGuideModal(4);
        });
        el.btnGuideSkip.addEventListener('click', closeGuideModal);
        el.btnGuidePrev.addEventListener('click', () => {
            if (guideSlideIndex > 0) {
                guideSlideIndex -= 1;
                renderGuideSlide();
            }
        });
        el.btnGuideNext.addEventListener('click', () => {
            if (guideSlideIndex < GUIDE_TOTAL_SLIDES - 1) {
                guideSlideIndex += 1;
                renderGuideSlide();
            } else {
                closeGuideModal();
            }
        });
        el.guideDotsWrap.querySelectorAll('.guide-dot').forEach((dot) => {
            dot.addEventListener('click', () => {
                guideSlideIndex = clampInt(dot.getAttribute('data-slide'), 0, GUIDE_TOTAL_SLIDES - 1, 0);
                renderGuideSlide();
            });
        });
        el.guideModal.addEventListener('click', (e) => {
            if (e.target === el.guideModal) closeGuideModal();
        });

        // Controles principales del temporizador de descansos
        el.btnStartRestSet.addEventListener('click', () => startRest('set'));
        el.btnStartRestExercise.addEventListener('click', () => startRest('exercise'));

        // Presets rápidos bajo cada tarjeta
        el.restSetQuickPresets.querySelectorAll('.rest-mini-chip').forEach((btn) => {
            btn.addEventListener('click', () => {
                settings.setRestSec = clampInt(btn.getAttribute('data-sec'), 15, 600, 60);
                saveSettings();
                renderRestUI();
            });
        });
        el.restExerciseQuickPresets.querySelectorAll('.rest-mini-chip').forEach((btn) => {
            btn.addEventListener('click', () => {
                settings.exerciseRestSec = clampInt(btn.getAttribute('data-sec'), 15, 900, 120);
                saveSettings();
                renderRestUI();
            });
        });

        // Zona táctil central gigante
        el.restClockZone.addEventListener('click', () => {
            getAudioCtx();
            if (state === 'IDLE' || state === 'READY') startRest('set');
            else if (state === 'ALERT') dismissAlertToReady();
            else togglePauseRest();
        });

        // Controles durante cuenta regresiva
        el.btnRestMinus15.addEventListener('click', () => adjustRestSeconds(-15));
        el.btnRestPlus15.addEventListener('click', () => adjustRestSeconds(15));
        el.btnRestReset.addEventListener('click', resetCurrentRest);
        el.btnRestSkip.addEventListener('click', skipCurrentRest);
        el.btnRestPauseResume.addEventListener('click', togglePauseRest);
        el.btnRestSwitchOther.addEventListener('click', () => {
            startRest(state === 'REST_SET' ? 'exercise' : 'set');
        });

        // Abrir / cerrar ajustes
        el.btnOpenRestSettings.addEventListener('click', openRestSettings);
        el.btnRestTopSettings.addEventListener('click', openRestSettings);
        el.btnRestConfigureLink.addEventListener('click', openRestSettings);
        el.btnCloseRestSettings.addEventListener('click', closeRestSettings);
        el.btnDoneRestSettings.addEventListener('click', closeRestSettings);
        el.restSettingsSheet.addEventListener('click', (e) => {
            if (e.target === el.restSettingsSheet) closeRestSettings();
        });

        // Ajustes de tiempo · Series
        el.restSetPresetRow.querySelectorAll('.preset-btn').forEach((btn) => {
            btn.addEventListener('click', () => {
                settings.setRestSec = clampInt(btn.getAttribute('data-sec'), 15, 600, 60);
                saveSettings();
                renderSettingsSheet();
            });
        });
        el.restSetMinMinus.addEventListener('click', () => {
            settings.setRestSec = clampInt(settings.setRestSec - 15, 15, 600, 60);
            saveSettings();
            renderSettingsSheet();
        });
        el.restSetMinPlus.addEventListener('click', () => {
            settings.setRestSec = clampInt(settings.setRestSec + 15, 15, 600, 60);
            saveSettings();
            renderSettingsSheet();
        });
        el.restSetSecInput.addEventListener('change', () => {
            settings.setRestSec = clampInt(el.restSetSecInput.value, 15, 600, 60);
            saveSettings();
            renderSettingsSheet();
        });

        // Ajustes de tiempo · Ejercicios
        el.restExPresetRow.querySelectorAll('.preset-btn').forEach((btn) => {
            btn.addEventListener('click', () => {
                settings.exerciseRestSec = clampInt(btn.getAttribute('data-sec'), 15, 900, 120);
                saveSettings();
                renderSettingsSheet();
            });
        });
        el.restExMinMinus.addEventListener('click', () => {
            settings.exerciseRestSec = clampInt(settings.exerciseRestSec - 15, 15, 900, 120);
            saveSettings();
            renderSettingsSheet();
        });
        el.restExMinPlus.addEventListener('click', () => {
            settings.exerciseRestSec = clampInt(settings.exerciseRestSec + 15, 15, 900, 120);
            saveSettings();
            renderSettingsSheet();
        });
        el.restExSecInput.addEventListener('change', () => {
            settings.exerciseRestSec = clampInt(el.restExSecInput.value, 15, 900, 120);
            saveSettings();
            renderSettingsSheet();
        });

        // Toggles de alertas
        el.restToggleWarn10.addEventListener('click', () => {
            settings.warning10sEnabled = !settings.warning10sEnabled;
            saveSettings();
            renderSettingsSheet();
        });
        el.restToggleSpeech.addEventListener('click', () => {
            settings.speechEnabled = !settings.speechEnabled;
            saveSettings();
            renderSettingsSheet();
        });
        el.restToggleVibrate.addEventListener('click', () => {
            settings.vibrateEnabled = !settings.vibrateEnabled;
            saveSettings();
            renderSettingsSheet();
        });
        el.btnTestRestAlert.addEventListener('click', () => {
            getAudioCtx();
            playFinishAlert('set');
            showToast('Alerta de prueba reproducida');
        });

        // Bluetooth
        el.restToggleBt.addEventListener('click', () => {
            settings.btEnabled = !settings.btEnabled;
            if (!settings.btEnabled && isMappingBt) {
                cancelBtMapping();
            }
            saveSettings();
            if (settings.btEnabled) {
                // Mostrar el panel ("Mapear botón") al instante sin esperar getAvailability()
                updateBtPanelUI();
                updateStatusStrip();
                checkBluetoothAvailability(true);
            } else {
                btStatusMessage = '';
                updateBtPanelUI();
                updateStatusStrip();
            }
        });
        el.btnMapBtKey.addEventListener('click', () => {
            if (isMappingBt) cancelBtMapping();
            else startBtMapping();
        });
        el.btnClearBtMap.addEventListener('click', () => {
            settings.btMappedKey = null;
            saveSettings();
            updateBtPanelUI();
            updateStatusStrip();
            showToast('Mapeo Bluetooth restaurado');
        });
        if (el.btnCheckBtSystem) {
            el.btnCheckBtSystem.addEventListener('click', promptSystemBluetooth);
        }

        // Voz
        el.restToggleVoice.addEventListener('click', () => {
            getAudioCtx();
            settings.voiceEnabled = !settings.voiceEnabled;
            saveSettings();
            if (settings.voiceEnabled) {
                startVoiceRecognition();
            } else {
                stopVoiceRecognition();
                updateVoiceUI();
                updateStatusStrip();
            }
        });

        // Doble aplauso
        el.restToggleClap.addEventListener('click', () => {
            getAudioCtx();
            settings.clapEnabled = !settings.clapEnabled;
            saveSettings();
            if (settings.clapEnabled) {
                startClapDetection();
            } else {
                stopClapDetection();
                updateClapUI();
                updateStatusStrip();
            }
        });
        el.restClapSensitivity.addEventListener('input', () => {
            const pct = clampInt(el.restClapSensitivity.value, 15, 85, 45);
            settings.clapThreshold = pct / 100;
            el.restClapSensitivityVal.textContent = `${pct}%`;
            el.restClapThresholdLine.style.left = `${pct}%`;
            saveSettings();
        });
        el.restClapActionSelect.addEventListener('change', () => {
            settings.clapAction = el.restClapActionSelect.value;
            saveSettings();
        });

        // Eventos globales
        document.addEventListener('keydown', handleKeydown);
        document.addEventListener('visibilitychange', () => {
            if (currentMode !== 'rest') return;
            if (document.visibilityState === 'visible') {
                requestRestWakeLock();
                if (!isPaused && (state === 'REST_SET' || state === 'REST_EXERCISE')) {
                    tick();
                }
                if (settings.voiceEnabled && !voiceActive && voiceStatus !== 'error') {
                    startVoiceRecognition();
                }
            }
        });
    }

    /* ==========================================================================
       14. INICIALIZACIÓN
       ========================================================================== */
    function init() {
        cacheElements();
        if (!el.restView) return;

        window.__activeAppMode = 'walk';
        el.restRingFill.style.strokeDasharray = String(REST_RING_CIRCUMFERENCE);
        el.restRingFill.style.strokeDashoffset = '0';

        loadSettings();
        if (settings.btEnabled) {
            checkBluetoothAvailability(false);
        }
        try {
            if (navigator.bluetooth && typeof navigator.bluetooth.addEventListener === 'function') {
                navigator.bluetooth.addEventListener('availabilitychanged', (event) => {
                    btAvailability = Boolean(event.value);
                    if (settings.btEnabled) {
                        checkBluetoothAvailability(false);
                    }
                });
            }
        } catch (e) {}
        renderSettingsSheet();
        updateStatusStrip();
        bindEvents();

        // Guía de bienvenida la primera vez que se usa la webapp
        try {
            if (!localStorage.getItem(GUIDE_SEEN_KEY)) {
                setTimeout(() => openGuideModal(0), 420);
            }
        } catch (e) {}
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
