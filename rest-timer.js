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
        speechSetText: 'Siguiente serie',
        speechExerciseText: 'Siguiente ejercicio',
        vibrateEnabled: true,
        voiceEnabled: false,
        cmdSet: 'serie, descanso',
        cmdExercise: 'ejercicio, cambio',
        cmdPlus15: 'más quince, quince',
        cmdSkip: 'saltar, listo',
        cmdPause: 'pausa, pausar, reanudar'
    };

    const VOICE_DEBOUNCE_MS = 1500;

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

    // Reconocimiento de voz
    let recognition = null;
    let voiceActive = false;
    let voiceStatus = 'off'; // 'off' | 'listening' | 'error' | 'unsupported'
    let voiceErrorText = '';
    let voiceLastHeard = '';
    let lastVoiceTriggerAt = 0;
    let voiceRestartCount = 0;
    let voiceRestartTimer = null;

    // Guía animada
    let guideSlideIndex = 0;
    const GUIDE_TOTAL_SLIDES = 4;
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
            'restToggleWarn10', 'restToggleSpeech', 'restSpeechPanelBody',
            'restSpeechSetInput', 'restSpeechExerciseInput',
            'restToggleVibrate', 'btnTestRestAlert', 'btnTestRestAlertEx',
            // Voice
            'restToggleVoice', 'restVoiceWarning', 'restVoicePanelBody',
            'restVoiceLastHeard', 'restCmdSet', 'restCmdExercise',
            'restCmdPlus15', 'restCmdSkip', 'restCmdPause',
            // Guide inside settings
            'btnGuideVoiceFromSettings',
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
        settings.warning10sEnabled = settings.warning10sEnabled !== false;
        settings.speechEnabled = settings.speechEnabled !== false;
        settings.speechSetText = sanitizeSpeechText(settings.speechSetText, DEFAULT_REST_SETTINGS.speechSetText);
        settings.speechExerciseText = sanitizeSpeechText(settings.speechExerciseText, DEFAULT_REST_SETTINGS.speechExerciseText);
        settings.vibrateEnabled = settings.vibrateEnabled !== false;
        settings.voiceEnabled = Boolean(settings.voiceEnabled);
        delete settings.btEnabled;
        delete settings.btMappedKey;
        delete settings.clapEnabled;
        delete settings.clapThreshold;
        delete settings.clapAction;
    }

    function sanitizeSpeechText(val, fallback) {
        const cleaned = String(val || '').trim().slice(0, 120);
        return cleaned || fallback;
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

    function getSpeechMessage(restType) {
        if (restType === 'exercise') {
            return sanitizeSpeechText(settings.speechExerciseText, DEFAULT_REST_SETTINGS.speechExerciseText);
        }
        return sanitizeSpeechText(settings.speechSetText, DEFAULT_REST_SETTINGS.speechSetText);
    }

    function playFinishAlert(restType) {
        if (restType === 'exercise') {
            // Campana más amplia y energética para cambio de ejercicio
            playTone(523.25, 0.22, 0, 'triangle', 0.38);
            playTone(659.25, 0.22, 0.16, 'triangle', 0.38);
            playTone(783.99, 0.28, 0.32, 'triangle', 0.42);
            playTone(1046.5, 0.55, 0.50, 'sine', 0.36);
            vibrate([240, 100, 240, 100, 420]);
            speakText(getSpeechMessage('exercise'));
        } else {
            // Campana limpia para siguiente serie
            playTone(587.33, 0.22, 0, 'sine', 0.38);
            playTone(880.00, 0.42, 0.18, 'sine', 0.40);
            playTone(1174.66, 0.45, 0.36, 'sine', 0.24);
            vibrate([220, 100, 320]);
            speakText(getSpeechMessage('set'));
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
       7. ATAJOS DE TECLADO (SOLO ESC PARA CERRAR MODALES)
       ========================================================================== */
    function handleKeydown(e) {
        if (currentMode !== 'rest' || e.key !== 'Escape') return;
        if (!el.guideModal.classList.contains('hidden')) {
            closeGuideModal();
        } else if (!el.restSettingsSheet.classList.contains('hidden')) {
            closeRestSettings();
        }
    }

    /* ==========================================================================
       8. RECONOCIMIENTO DE VOZ (SpeechRecognition es-MX)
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
            voiceErrorText = 'Tu navegador no soporta reconocimiento de voz. Usa los controles táctiles.';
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
                        : 'Permiso de micrófono denegado. Usa los controles táctiles.';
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
       9. RENDERIZADO DE UI Y STATUS STRIP
       ========================================================================== */
    function updateStatusStrip() {
        const vOn = voiceStatus === 'listening';
        const vErr = voiceStatus === 'error' || voiceStatus === 'unsupported';
        if (el.restStatusMic && el.restStatusMicText) {
            el.restStatusMic.classList.toggle('is-active', vOn);
            el.restStatusMic.classList.toggle('is-warn', !vOn && vErr);
            if (vOn) {
                el.restStatusMicText.textContent = 'Voz activa';
            } else if (vErr) {
                el.restStatusMicText.textContent = 'Voz sin acceso';
            } else {
                el.restStatusMicText.textContent = 'Voz off';
            }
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
            el.restSubHint.textContent = 'Elige serie o ejercicio, o usa comandos de voz';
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
                ? 'Toca el reloj o di "pausa" para continuar'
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
        if (el.restSpeechPanelBody) {
            el.restSpeechPanelBody.classList.toggle('hidden', !settings.speechEnabled);
        }
        if (el.restSpeechSetInput) {
            el.restSpeechSetInput.value = settings.speechSetText;
        }
        if (el.restSpeechExerciseInput) {
            el.restSpeechExerciseInput.value = settings.speechExerciseText;
        }
        el.restToggleVibrate.setAttribute('aria-checked', String(settings.vibrateEnabled));

        el.restCmdSet.value = settings.cmdSet;
        el.restCmdExercise.value = settings.cmdExercise;
        el.restCmdPlus15.value = settings.cmdPlus15;
        el.restCmdSkip.value = settings.cmdSkip;
        el.restCmdPause.value = settings.cmdPause;

        updateVoiceUI();
    }

    function openRestSettings() {
        renderSettingsSheet();
        el.restSettingsSheet.classList.remove('hidden');
    }

    function closeRestSettings() {
        // Guardar cambios de mensajes de voz y comandos al cerrar
        if (el.restSpeechSetInput) {
            settings.speechSetText = sanitizeSpeechText(el.restSpeechSetInput.value, DEFAULT_REST_SETTINGS.speechSetText);
        }
        if (el.restSpeechExerciseInput) {
            settings.speechExerciseText = sanitizeSpeechText(el.restSpeechExerciseInput.value, DEFAULT_REST_SETTINGS.speechExerciseText);
        }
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
            } else {
                stopLoops();
                isPaused = false;
                state = 'IDLE';
                stopVoiceRecognition();
                releaseRestWakeLock();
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
       11. GUÍA ANIMADA INTERACTIVA (INTRO + CAMINADORA + DESCANSOS + VOZ)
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
        el.btnGuideVoiceFromSettings.addEventListener('click', () => {
            closeRestSettings();
            openGuideModal(3);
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
        if (el.restSpeechSetInput) {
            el.restSpeechSetInput.addEventListener('input', () => {
                settings.speechSetText = el.restSpeechSetInput.value.slice(0, 120);
                saveSettings();
            });
            el.restSpeechSetInput.addEventListener('change', () => {
                settings.speechSetText = sanitizeSpeechText(el.restSpeechSetInput.value, DEFAULT_REST_SETTINGS.speechSetText);
                el.restSpeechSetInput.value = settings.speechSetText;
                saveSettings();
            });
        }
        if (el.restSpeechExerciseInput) {
            el.restSpeechExerciseInput.addEventListener('input', () => {
                settings.speechExerciseText = el.restSpeechExerciseInput.value.slice(0, 120);
                saveSettings();
            });
            el.restSpeechExerciseInput.addEventListener('change', () => {
                settings.speechExerciseText = sanitizeSpeechText(el.restSpeechExerciseInput.value, DEFAULT_REST_SETTINGS.speechExerciseText);
                el.restSpeechExerciseInput.value = settings.speechExerciseText;
                saveSettings();
            });
        }
        el.restToggleVibrate.addEventListener('click', () => {
            settings.vibrateEnabled = !settings.vibrateEnabled;
            saveSettings();
            renderSettingsSheet();
        });
        el.btnTestRestAlert.addEventListener('click', () => {
            getAudioCtx();
            if (el.restSpeechSetInput) {
                settings.speechSetText = sanitizeSpeechText(el.restSpeechSetInput.value, DEFAULT_REST_SETTINGS.speechSetText);
                saveSettings();
            }
            playFinishAlert('set');
            showToast('Alerta de serie reproducida');
        });
        if (el.btnTestRestAlertEx) {
            el.btnTestRestAlertEx.addEventListener('click', () => {
                getAudioCtx();
                if (el.restSpeechExerciseInput) {
                    settings.speechExerciseText = sanitizeSpeechText(el.restSpeechExerciseInput.value, DEFAULT_REST_SETTINGS.speechExerciseText);
                    saveSettings();
                }
                playFinishAlert('exercise');
                showToast('Alerta de ejercicio reproducida');
            });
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
