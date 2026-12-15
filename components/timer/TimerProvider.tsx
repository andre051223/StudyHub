'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from 'react';
import { createPortal } from 'react-dom';
import { toast } from 'sonner';
import { createSessionAction } from '@/app/(app)/timer/actions';
import type { PomodoroSettings, StudySession, TimerMode, TimerState } from '@/lib/types';
import { formatDuration } from '@/lib/utils';
import { defaultTimerState, normalizeTimerState, phaseMinutes } from '@/lib/timer';
import { createTickWorker } from '@/lib/tick-worker';
import { pickExercise, shouldOfferActiveBreak, type ActiveBreakExercise } from '@/lib/active-break';
import { isSoundEnabled } from '@/hooks/useSoundPreference';
import { getActiveBreakMinutes, isActiveBreakEnabled } from '@/hooks/useActiveBreakPreference';
import { ActiveBreakModal } from './ActiveBreakModal';
import { MiniTimer } from './MiniTimer';

// ── Motor del temporizador ──────────────────────────────────────
//
// Vive en el layout de (app) y no en la página /timer para que el reloj siga
// funcionando —campana, notificación, guardado de la sesión y ventana
// flotante— mientras el usuario navega por notas, tareas o la agenda. Antes
// estaba dentro de `TimerClient`: al salir de /timer el componente se
// desmontaba y la sesión no se registraba hasta volver a esa página.
//
// `TimerClient` (la pantalla de /timer) y `TimerIndicator` (el reloj flotante
// del resto de páginas) son solo vistas sobre este contexto.
//
// Regla de los controles: todo clic cambia el estado *en el acto* y de forma
// síncrona; lo que necesita red (guardar la sesión) va después, en segundo
// plano. Antes "Detener" esperaba al Server Action para parar el reloj: con la
// red lenta el clic parecía no hacer nada, el usuario insistía y cada clic
// guardaba otra sesión (8 clics = 8 sesiones y 8 avisos).

//
// Modos: «Trabajo profundo» (`simple`, cuenta atrás de 10 a 45 min),
// cronómetro (`stopwatch`) y Pomodoro (`pomodoro`, bloques de foco y
// descansos; la duración de cada tramo la da la fase, ver `phaseMinutes`). El
// estado guardado se normaliza al cargar (lib/timer.ts, `normalizeTimerState`).

const STORAGE_KEY = 'studyhub_timer_state';

/** Etiqueta visible de cada modo del reloj. */
export const TIMER_MODE_LABELS: Record<TimerMode, string> = {
  simple: 'Trabajo profundo',
  stopwatch: 'Cronómetro',
  pomodoro: 'Pomodoro',
};

/**
 * Id de la sesión que se está cronometrando. Se genera al arrancar y viaja con
 * el guardado: si la misma sesión llega dos veces al servidor (dos pestañas que
 * terminan a la vez, un reintento), la segunda no crea otra fila.
 */
function newSessionId(): string | null {
  try {
    return crypto.randomUUID();
  } catch {
    return null;
  }
}

/**
 * Variables de tema que necesita el MiniTimer. La ventana flotante es otro
 * documento: no hereda las variables de <html> de la pestaña, así que se
 * copian ya resueltas.
 */
const PIP_VARS = [
  '--color-surface',
  '--color-text',
  '--color-text-soft',
  '--color-gray-border',
  '--color-gray-light',
  '--color-gray-mid',
  '--color-primary',
  '--color-primary-dark',
  '--color-primary-soft',
  '--color-on-primary',
];

/** Copia (o actualiza) en la ventana flotante el tema actual. */
function syncPipStyles(pip: Window) {
  const root = getComputedStyle(document.documentElement);
  const vars = PIP_VARS.map((v) => `${v}: ${root.getPropertyValue(v).trim()};`).join(' ');
  let style = pip.document.getElementById('studyhub-vars');
  if (!style) {
    style = pip.document.createElement('style');
    style.id = 'studyhub-vars';
    pip.document.head.appendChild(style);
  }
  style.textContent = `body { ${vars} }`;
  pip.document.documentElement.dataset.theme = document.documentElement.dataset.theme ?? 'light';
}

/**
 * Estado leído de localStorage, normalizado a la versión actual (duración de
 * «Trabajo profundo» de 10 a 45 min, fase del Pomodoro válida). Ver lib/timer.ts.
 */
function parseStoredState(raw: string): TimerState | null {
  try {
    return normalizeTimerState(JSON.parse(raw), Date.now());
  } catch {
    return null;
  }
}

/** Instante (ms epoch) en que termina el tramo en curso de un modo con cuenta atrás. */
function scheduledEnd(s: TimerState, p: PomodoroSettings): number {
  return s.startedAt! + s.totalPausedMs + phaseMinutes(s, p) * 60_000;
}

/** Margen a partir del cual un final se considera "tardío" (pestaña dormida). */
const LATE_THRESHOLD_MS = 60_000;

const timeFormatter = new Intl.DateTimeFormat('es', { hour: '2-digit', minute: '2-digit' });

function computeElapsedSeconds(s: TimerState): number {
  if (!s.isRunning && !s.isPaused) return 0;
  const now = s.isPaused ? s.pausedAt! : Date.now();
  return Math.max(0, Math.floor((now - s.startedAt! - s.totalPausedMs) / 1000));
}

function computeSecondsLeft(s: TimerState, p: PomodoroSettings): number {
  const total = phaseMinutes(s, p) * 60;
  if (!s.isRunning && !s.isPaused) return total;
  return Math.max(0, total - computeElapsedSeconds(s));
}

/** Valor que muestra el reloj: restante en cuenta atrás, transcurrido en el cronómetro. */
function displayValue(s: TimerState, p: PomodoroSettings): number {
  return s.mode === 'stopwatch' ? computeElapsedSeconds(s) : computeSecondsLeft(s, p);
}

/** Pausa activa en pantalla. `id` distingue una de la siguiente. */
interface ActiveBreak {
  id: number;
  minutes: number;
  exercise: ActiveBreakExercise;
}

type SavedListener = (session: StudySession) => void;

interface TimerContextValue {
  state: TimerState;
  /** Para los ajustes previos al arranque: modo, duración, tarea, categoría. */
  setState: Dispatch<SetStateAction<TimerState>>;
  /** Duración total del tramo en curso, en segundos. */
  totalDuration: number;
  /** «Trabajo profundo», «Cronómetro» o la fase del Pomodoro. */
  phaseLabel: string;
  /** Pomodoro detenido entre un bloque y su descanso, esperando decisión. */
  awaitingBreak: boolean;
  /** Pomodoro detenido tras un descanso, esperando a que empiece el siguiente bloque. */
  awaitingFocus: boolean;
  startLabel: string;
  pomodoro: PomodoroSettings;
  setPomodoro: (p: PomodoroSettings) => void;
  /**
   * Sesión recién completada, a la espera de que el usuario diga cómo le fue.
   * Con la pausa activa en pantalla es null: se pregunta al cerrarla.
   */
  pendingRating: StudySession | null;
  setPendingRating: Dispatch<SetStateAction<StudySession | null>>;
  pipOpen: boolean;
  openPiP: () => Promise<void>;
  start: () => void;
  pause: () => void;
  resume: () => void;
  stop: () => void;
  skipBreak: () => void;
  changeMode: (mode: TimerMode) => void;
  /** Suscripción a las sesiones que guarda el reloj (para refrescar listas). */
  onSessionSaved: (listener: SavedListener) => () => void;
}

const TimerContext = createContext<TimerContextValue | null>(null);

// El segundero va en un contexto aparte: cambia cada segundo, y si viajara con
// el resto del estado haría re-renderizar cada segundo a todo consumidor de
// `useTimer` —en /timer, el historial y los gráficos de estadísticas—,
// compitiendo en el hilo principal con los clics de los controles.
const TimerClockContext = createContext<number | null>(null);

export function useTimer(): TimerContextValue {
  const ctx = useContext(TimerContext);
  if (!ctx) throw new Error('useTimer debe usarse dentro de <TimerProvider>');
  return ctx;
}

/** Restante en cuenta atrás; transcurrido en el cronómetro. */
export function useTimerClock(): number {
  const seconds = useContext(TimerClockContext);
  if (seconds === null) throw new Error('useTimerClock debe usarse dentro de <TimerProvider>');
  return seconds;
}

interface Props {
  initialPomodoro: PomodoroSettings;
  children: React.ReactNode;
}

export function TimerProvider({ initialPomodoro, children }: Props) {
  const [state, setStateRaw] = useState<TimerState>(defaultTimerState);
  const [secondsLeft, setSecondsLeft] = useState(defaultTimerState.durationMinutes * 60);
  const [pomodoro, setPomodoro] = useState(initialPomodoro);
  const [pendingRating, setPendingRating] = useState<StudySession | null>(null);
  const [activeBreak, setActiveBreak] = useState<ActiveBreak | null>(null);
  /** Último ejercicio propuesto, para no repetirlo en la siguiente pausa. */
  const lastExerciseRef = useRef<string | null>(null);
  const [pipWindow, setPipWindow] = useState<Window | null>(null);
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const listenersRef = useRef(new Set<SavedListener>());

  // `stateRef` es la fuente de verdad de los manejadores y se escribe de forma
  // síncrona en cada cambio (`commit`), no en un effect posterior al render.
  // Así un segundo clic que llega antes de que React pinte ya ve el estado que
  // dejó el primero: pausar dos veces no pisa `pausedAt`, y detener dos veces
  // no guarda dos sesiones.
  const stateRef = useRef(state);
  const commit = useCallback((next: TimerState) => {
    stateRef.current = next;
    setStateRaw(next);
  }, []);
  const setState = useCallback<Dispatch<SetStateAction<TimerState>>>(
    (action) => commit(typeof action === 'function' ? action(stateRef.current) : action),
    [commit]
  );

  // Los callbacks asíncronos (latido, guardado) tienen que ver siempre los
  // últimos ajustes del Pomodoro, que la pestaña de metas o Configuración
  // pueden cambiar con el reloj en marcha.
  const pomodoroRef = useRef(pomodoro);
  useEffect(() => { pomodoroRef.current = pomodoro; });

  // Load persisted state on mount (client only). Se hace en un effect, y no en
  // un inicializador lazy de useState, para que el render del servidor y el
  // primer render del cliente coincidan (localStorage no existe en SSR) y no se
  // produzca un mismatch de hidratación.
  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      const parsed = saved ? parseStoredState(saved) : null;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- hidratación desde localStorage
      if (parsed) commit(parsed);
    } catch {}
  }, [commit]);

  // Persist state to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {}
  }, [state]);

  // Con StudyHub abierto en varias pestañas, cada una corre su propio motor
  // sobre el mismo estado guardado. Sin esto, pausar o detener en una dejaba
  // a la otra corriendo (y guardando la sesión al terminar). `storage` solo se
  // dispara en las *otras* pestañas, y no se dispara si el valor no cambia, así
  // que reescribir lo recibido no provoca un eco.
  useEffect(() => {
    function onStorage(e: StorageEvent) {
      if (e.key !== STORAGE_KEY || !e.newValue) return;
      const next = parseStoredState(e.newValue);
      if (next) commit(next);
    }
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [commit]);

  // `handleComplete` se recrea en cada render, pero el latido no debe
  // reiniciarse por eso: se invoca a través de un ref.
  const handleCompleteRef = useRef(handleComplete);
  useEffect(() => { handleCompleteRef.current = handleComplete; });

  const phaseLabel =
    state.mode === 'pomodoro'
      ? state.phase === 'focus'
        ? `Foco · bloque ${state.cyclesDone + 1}`
        : state.phase === 'long_break'
        ? 'Descanso largo'
        : 'Descanso'
      : TIMER_MODE_LABELS[state.mode];

  // Tick. `secondsLeft` holds the value shown on screen: remaining seconds for
  // the countdown, elapsed seconds for the stopwatch.
  useEffect(() => {
    if (state.isRunning && !state.isPaused) {
      const onTick = () => {
        const s = stateRef.current;
        if (!s.isRunning || s.isPaused) return;
        const value = displayValue(s, pomodoroRef.current);
        setSecondsLeft(value);
        // The stopwatch counts up with no target, so it never auto-completes.
        // `handleComplete` deja el reloj parado de forma síncrona, así que el
        // siguiente latido ya no vuelve a entrar aquí.
        if (s.mode !== 'stopwatch' && value <= 0) handleCompleteRef.current();
      };

      // El latido sale de un Worker y no de un setInterval de la página: con
      // la pestaña oculta más de 5 min, Chrome/Edge agrupan los temporizadores
      // de la página a un disparo por minuto (o los congelan del todo), y la
      // sesión se daba por terminada solo al volver. Los Workers dedicados no
      // sufren ese recorte. Si el navegador no permite crearlo, se cae al
      // intervalo de siempre.
      const worker = createTickWorker(500);
      if (worker) {
        worker.onmessage = onTick;
      } else {
        tickRef.current = setInterval(onTick, 500);
      }

      // Al volver a la pestaña (o al salir de una suspensión) se recalcula al
      // instante en lugar de esperar al siguiente latido.
      const onVisible = () => { if (document.visibilityState === 'visible') onTick(); };
      document.addEventListener('visibilitychange', onVisible);
      window.addEventListener('pageshow', onVisible);
      window.addEventListener('focus', onVisible);

      return () => {
        worker?.terminate();
        if (tickRef.current) clearInterval(tickRef.current);
        document.removeEventListener('visibilitychange', onVisible);
        window.removeEventListener('pageshow', onVisible);
        window.removeEventListener('focus', onVisible);
      };
    }

    if (tickRef.current) clearInterval(tickRef.current);
    setSecondsLeft(displayValue(stateRef.current, pomodoroRef.current));
  }, [
    state.isRunning,
    state.isPaused,
    state.startedAt,
    state.durationMinutes,
    state.mode,
    state.phase,
    pomodoro,
  ]);

  // Mientras el reloj corre se retiene un Web Lock. Chromium (Chrome y Edge)
  // no congela ni descarta una pestaña que tiene un lock tomado; sin él, las
  // "pestañas en suspensión" de Edge dormían la página a mitad de sesión, la
  // ventana flotante se cerraba con ella y nada se registraba hasta volver.
  useEffect(() => {
    if (!state.isRunning || !('locks' in navigator)) return;
    let release: () => void = () => {};
    const held = new Promise<void>((resolve) => { release = resolve; });
    navigator.locks
      .request(`studyhub-timer-${Math.random().toString(36).slice(2)}`, () => held)
      .catch(() => {});
    return () => release();
  }, [state.isRunning]);

  // ── Ventana flotante ────────────────────────────────────────

  async function openPiP() {
    if (!('documentPictureInPicture' in window)) {
      toast.error('Tu navegador no soporta la ventana flotante. Usa Chrome o Edge 116+.');
      return;
    }
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const pip: Window = await (window as any).documentPictureInPicture.requestWindow({
        // Lo justo para una fila: punto + fase/reloj a la izquierda, botones a
        // la derecha. Las etiquetas largas se recortan con puntos suspensivos.
        width: 280,
        height: 64,
        disallowReturnToOpener: false,
      });

      // Reset de la ventana flotante + copia de las variables de tema actuales
      // para que el MiniTimer herede los colores (incluido el modo oscuro) y su
      // contenido escale al redimensionar la ventana. Se vuelve a copiar cada
      // vez que cambia el tema (ver el efecto de `pipWindow`).
      const reset = pip.document.createElement('style');
      reset.textContent = 'html, body { margin: 0; height: 100%; overflow: hidden; }';
      pip.document.head.appendChild(reset);
      syncPipStyles(pip);

      // Icono y título propios. El documento de la ventana flotante nace en
      // blanco (about:blank), así que sin esto el navegador le pone su propio
      // icono y no se distingue de cualquier otra ventana. La URL va absoluta
      // porque about:blank no resuelve rutas relativas contra el sitio.
      const icon = pip.document.createElement('link');
      icon.rel = 'icon';
      icon.type = 'image/png';
      icon.href = new URL('/icons/timer', window.location.origin).href;
      pip.document.head.appendChild(icon);
      pip.document.title = 'StudyHub · Tiempo de estudio';

      // Solo se olvida la ventana si sigue siendo la actual: un `pagehide`
      // tardío de una ventana anterior no debe dejar huérfana a la nueva.
      pip.addEventListener('pagehide', () => setPipWindow((cur) => (cur === pip ? null : cur)));
      setPipWindow(pip);
    } catch {
      toast.error('No se pudo abrir la ventana flotante');
    }
  }

  // Los controles se recrean en cada render. Envolverlos en callbacks estables
  // evita que la ventana flotante se vuelva a renderizar solo porque cambió la
  // identidad de una función, y da a los consumidores del contexto funciones
  // que no cambian.
  const handlersRef = useRef({ handleStart, handlePause, handleResume, handleStop, handleSkipBreak, openPiP });
  useEffect(() => {
    handlersRef.current = { handleStart, handlePause, handleResume, handleStop, handleSkipBreak, openPiP };
  });
  const stable = useRef({
    start: () => handlersRef.current.handleStart(),
    pause: () => handlersRef.current.handlePause(),
    resume: () => handlersRef.current.handleResume(),
    stop: () => handlersRef.current.handleStop(),
    skipBreak: () => handlersRef.current.handleSkipBreak(),
    openPiP: () => handlersRef.current.openPiP(),
  }).current;

  const awaitingBreak =
    state.mode === 'pomodoro' && state.phase !== 'focus' && !state.isRunning;
  const awaitingFocus =
    state.mode === 'pomodoro' && state.phase === 'focus' && !state.isRunning && state.cyclesDone > 0;
  const startLabel =
    state.mode !== 'pomodoro'
      ? 'Iniciar'
      : awaitingBreak
      ? 'Iniciar descanso'
      : awaitingFocus
      ? `Iniciar bloque ${state.cyclesDone + 1}`
      : 'Iniciar';

  // El título de la ventana flotante (lo que se ve en la barra y en Alt+Tab).
  useEffect(() => {
    if (pipWindow) pipWindow.document.title = `${formatDuration(secondsLeft)} · ${phaseLabel} · StudyHub`;
  }, [pipWindow, secondsLeft, phaseLabel]);

  // El proveedor solo se desmonta al salir del área autenticada (cerrar
  // sesión): la ventana flotante se cierra para no dejar un reloj huérfano.
  const pipWindowRef = useRef<Window | null>(null);
  useEffect(() => { pipWindowRef.current = pipWindow; }, [pipWindow]);
  useEffect(() => () => pipWindowRef.current?.close(), []);

  // Con la ventana abierta, cambiar el tema recolorea <html> de la pestaña; la
  // ventana es otro documento y hay que avisarle.
  useEffect(() => {
    if (!pipWindow) return;
    const observer = new MutationObserver(() => syncPipStyles(pipWindow));
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme', 'style'],
    });
    return () => observer.disconnect();
  }, [pipWindow]);

  // ── Avisos ──────────────────────────────────────────────────

  function playBell() {
    // Ajuste de Configuración › Sonido. Se lee en el momento de sonar, no al
    // montar, para respetar un cambio hecho en otra pestaña. La notificación
    // del navegador no depende de él.
    if (!isSoundEnabled()) return;
    try {
      if (!audioRef.current) {
        audioRef.current = new Audio('/sounds/bell.wav');
      }
      audioRef.current.play().catch(() => {
        // Fallback to Web Audio API
        const ctx = new AudioContext();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.frequency.value = 880;
        osc.type = 'sine';
        gain.gain.setValueAtTime(0.5, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 1.5);
        osc.start(ctx.currentTime);
        osc.stop(ctx.currentTime + 1.5);
      });
    } catch {}
  }

  function sendBrowserNotification(message: string) {
    if ('Notification' in window && Notification.permission === 'granted') {
      new Notification('StudyHub', { body: message, icon: '/icons/timer' });
    }
  }

  /**
   * Pide permiso de notificaciones sin bloquear el arranque. Solo desde la
   * pestaña principal: pulsado desde la ventana flotante, el aviso aparecía en
   * la pestaña oculta (o como aviso silencioso en Edge), la promesa no se
   * resolvía y, como el arranque la esperaba, el reloj no empezaba.
   */
  function requestNotificationPermission() {
    if (!('Notification' in window) || Notification.permission !== 'default') return;
    if (!document.hasFocus()) return;
    Notification.requestPermission().catch(() => {});
  }

  // ── Ciclo del reloj ─────────────────────────────────────────

  /**
   * Instante real en que terminó el tramo y si se detectó tarde.
   *
   * Si el navegador durmió la pestaña, el final se detecta al despertar, a
   * veces horas después. La sesión se registra igualmente con la hora en que
   * terminó de verdad, no con la de la detección, para que el historial, la
   * racha y la gráfica del día no se desplacen.
   */
  function resolveEnd(s: TimerState): { endAt: number; late: boolean } {
    const endAt = Math.min(Date.now(), scheduledEnd(s, pomodoroRef.current));
    return { endAt, late: Date.now() - endAt > LATE_THRESHOLD_MS };
  }

  /** Aviso de fin: con campana si es puntual; si llega tarde, solo el toast con la hora real. */
  function announceEnd(late: boolean, endAt: number, message: string) {
    if (late) {
      toast.info(`${message} (terminó a las ${timeFormatter.format(endAt)})`);
      return;
    }
    playBell();
    sendBrowserNotification(message);
  }

  // ── Pausa activa ────────────────────────────────────────────
  //
  // Independiente del reloj: no lo para ni lo arranca, y no se guarda.

  function nextExercise(): ActiveBreakExercise {
    const exercise = pickExercise(lastExerciseRef.current);
    lastExerciseRef.current = exercise.id;
    return exercise;
  }

  /** ¿Toca proponer la pausa al terminar `s`? `cyclesDone` incluye el bloque recién terminado. */
  function wantsActiveBreak(s: TimerState, cyclesDone: number, late: boolean): boolean {
    const p = pomodoroRef.current;
    return (
      isActiveBreakEnabled() &&
      shouldOfferActiveBreak(s.mode, phaseMinutes(s, p), cyclesDone, p.cyclesBeforeLongBreak, late)
    );
  }

  function openActiveBreak() {
    const exercise = nextExercise();
    setActiveBreak((prev) => ({ id: (prev?.id ?? 0) + 1, minutes: getActiveBreakMinutes(), exercise }));
  }

  function changeExercise() {
    const exercise = nextExercise();
    setActiveBreak((prev) => prev && { ...prev, exercise });
  }

  /** Estado de reposo que conserva los ajustes del usuario (modo, duración, tarea, categoría). */
  function idleFrom(s: TimerState): TimerState {
    return {
      ...defaultTimerState,
      mode: s.mode,
      durationMinutes: s.durationMinutes,
      categoryId: s.categoryId,
      taskId: s.taskId,
    };
  }

  function handleComplete() {
    const s = stateRef.current;
    if (!s.isRunning) return;
    if (s.mode === 'pomodoro') {
      handlePomodoroPhaseEnd(s);
      return;
    }

    const { endAt, late } = resolveEnd(s);
    // Primero se para el reloj y después se guarda: ver la regla de los
    // controles al principio del archivo.
    commit(idleFrom(s));
    const offerBreak = wantsActiveBreak(s, 0, late);
    announceEnd(
      late,
      endAt,
      offerBreak
        ? `Hora de una pausa activa. Completaste ${s.durationMinutes} minutos de trabajo profundo.`
        : '¡Sesión completada! Tiempo de descansar.'
    );
    if (!late) toast.success('¡Sesión completada!');
    if (offerBreak) openActiveBreak();
    void saveSession(s, true, endAt).then((saved) => {
      if (saved) setPendingRating(saved);
    });
  }

  /**
   * Fin de una fase del Pomodoro.
   *
   * Cada bloque de foco se guarda como su propia sesión: es tiempo realmente
   * estudiado y tiene que contar aunque la tanda se abandone a la mitad. Los
   * descansos no se guardan —no son estudio— y por eso tampoco preguntan qué
   * tal fueron.
   *
   * Las fases no se encadenan solas: al terminar un bloque el reloj se detiene
   * en el descanso que toca y el usuario elige si iniciarlo o saltarlo
   * (`handleSkipBreak`); al terminar el descanso espera a que inicie el
   * siguiente bloque. Encadenarlas arrancaba descansos y bloques que nadie
   * estaba mirando.
   */
  function handlePomodoroPhaseEnd(s: TimerState) {
    const { endAt, late } = resolveEnd(s);
    const idle = {
      isRunning: false,
      isPaused: false,
      startedAt: null,
      pausedAt: null,
      totalPausedMs: 0,
      sessionId: null,
    };

    if (s.phase !== 'focus') {
      commit({ ...s, ...idle, phase: 'focus' });
      announceEnd(late, endAt, `Fin del descanso. Inicia el bloque ${s.cyclesDone + 1} cuando quieras.`);
      if (!late) toast.info('Fin del descanso');
      return;
    }

    const cyclesDone = s.cyclesDone + 1;
    const longBreak = cyclesDone % pomodoroRef.current.cyclesBeforeLongBreak === 0;

    commit({ ...s, ...idle, phase: longBreak ? 'long_break' : 'break', cyclesDone });
    const offerBreak = wantsActiveBreak(s, cyclesDone, late);
    announceEnd(
      late,
      endAt,
      offerBreak
        ? 'Hora de una pausa activa. Completaste la tanda de Pomodoro.'
        : longBreak
        ? '¡Tanda completada! Puedes iniciar el descanso largo o seguir con otro bloque.'
        : `Bloque ${cyclesDone} completado. Inicia el descanso o pasa al siguiente bloque.`
    );
    if (!late) toast.success(longBreak ? '¡Tanda completada!' : `Bloque ${cyclesDone} completado`);
    // El reloj ya quedó en el descanso largo, esperando la decisión del
    // usuario; la pausa activa no lo reemplaza.
    if (offerBreak) openActiveBreak();
    void saveSession(s, true, endAt).then((saved) => {
      if (saved) setPendingRating(saved);
    });
  }

  /**
   * Guarda la sesión descrita por `s`, una instantánea tomada en el momento
   * del clic o del final del tramo. Recibe el estado en vez de leer `stateRef`
   * porque, cuando la respuesta llega, el reloj ya está en reposo.
   */
  async function saveSession(
    s: TimerState,
    completed: boolean,
    endAt: number = Date.now()
  ): Promise<StudySession | null> {
    const isCountdown = s.mode !== 'stopwatch';
    const planned = phaseMinutes(s, pomodoroRef.current);
    // Tiempo realmente estudiado. En el cronómetro no hay duración planeada,
    // así que se usa el tiempo transcurrido directamente.
    const actual = Math.max(
      0,
      isCountdown
        ? planned * 60 - computeSecondsLeft(s, pomodoroRef.current)
        : computeElapsedSeconds(s)
    );
    try {
      // Por Server Action: SessionModel valida el rango de la duración planeada
      // según el modo y que el tiempo transcurrido no sea negativo ni absurdo.
      const result = await createSessionAction({
        id: s.sessionId ?? undefined,
        category_id: s.categoryId,
        task_id: s.taskId,
        // El cronómetro no tiene duración planeada: se guarda null.
        duration_minutes: isCountdown ? planned : null,
        actual_duration_seconds: actual,
        mode: s.mode,
        // El bloque en curso solo suma si llegó al final: detener a la mitad
        // guarda el tiempo estudiado, no un pomodoro completado.
        pomodoro_cycles_completed:
          s.mode === 'pomodoro' ? s.cyclesDone + (completed ? 1 : 0) : 0,
        started_at: new Date(s.startedAt!).toISOString(),
        completed_at: completed ? new Date(endAt).toISOString() : null,
      });

      if (!result.ok) {
        toast.error(result.error);
        return null;
      }

      listenersRef.current.forEach((listener) => listener(result.data));
      return result.data;
    } catch {
      // Error de red o del servidor: el reloj ya se detuvo, así que hay que
      // decirlo, o la sesión se perdería sin que nadie se entere.
      toast.error('No se pudo guardar la sesión. Revisa tu conexión.');
      return null;
    }
  }

  function handleStart() {
    const s = stateRef.current;
    if (s.isRunning) return;
    commit({
      ...s,
      isRunning: true,
      isPaused: false,
      startedAt: Date.now(),
      pausedAt: null,
      totalPausedMs: 0,
      sessionId: newSessionId(),
    });
    requestNotificationPermission();
  }

  /** Pasa directamente del final de un bloque al siguiente, sin descanso. */
  function handleSkipBreak() {
    const s = stateRef.current;
    if (s.isRunning) return;
    commit({
      ...s,
      phase: 'focus',
      isRunning: true,
      isPaused: false,
      startedAt: Date.now(),
      pausedAt: null,
      totalPausedMs: 0,
      sessionId: newSessionId(),
    });
    requestNotificationPermission();
  }

  function handlePause() {
    const s = stateRef.current;
    // Sin esta guarda, un segundo "Pausar" movía `pausedAt` al instante del
    // segundo clic y el tramo ya pausado se contaba como tiempo estudiado.
    if (!s.isRunning || s.isPaused) return;
    commit({ ...s, isPaused: true, pausedAt: Date.now() });
  }

  function handleResume() {
    const s = stateRef.current;
    if (!s.isRunning || !s.isPaused) return;
    commit({
      ...s,
      isPaused: false,
      totalPausedMs: s.totalPausedMs + (Date.now() - (s.pausedAt ?? Date.now())),
      pausedAt: null,
    });
  }

  function handleStop() {
    const s = stateRef.current;
    const awaiting = s.mode === 'pomodoro' && (s.phase !== 'focus' || s.cyclesDone > 0);
    // Nada que detener: el reloj ya está en reposo (p. ej. clics repetidos).
    if (!s.isRunning && !awaiting) return;

    // Primero se para el reloj, en el acto; el guardado va después y en
    // segundo plano. Un clic repetido llega ya con el reloj en reposo y sale
    // por la guarda de arriba.
    commit(idleFrom(s));
    toast.info(s.startedAt ? 'Sesión detenida' : 'Tanda reiniciada');

    // Detener durante un descanso no guarda nada: un descanso no es estudio, y
    // registrarlo inflaría el tiempo del día con minutos que nadie estudió.
    const isBreak = s.mode === 'pomodoro' && s.phase !== 'focus';
    if (s.startedAt && !isBreak) void saveSession(s, false);
  }

  const changeMode = useCallback((mode: TimerMode) => {
    if (stateRef.current.isRunning) return;
    // Cambiar de modo reinicia la tanda: los bloques completados pertenecen al
    // ciclo que se abandona.
    setState((prev) => ({ ...prev, mode, phase: 'focus', cyclesDone: 0 }));
  }, [setState]);

  const onSessionSaved = useCallback((listener: SavedListener) => {
    const listeners = listenersRef.current;
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  }, []);

  const totalDuration = phaseMinutes(state, pomodoro) * 60;
  const pipOpen = pipWindow !== null;

  const value = useMemo<TimerContextValue>(
    () => ({
      state,
      setState,
      totalDuration,
      phaseLabel,
      awaitingBreak,
      awaitingFocus,
      startLabel,
      pomodoro,
      setPomodoro,
      pendingRating: activeBreak ? null : pendingRating,
      setPendingRating,
      pipOpen,
      ...stable,
      changeMode,
      onSessionSaved,
    }),
    [
      state,
      setState,
      totalDuration,
      phaseLabel,
      awaitingBreak,
      awaitingFocus,
      startLabel,
      pomodoro,
      pendingRating,
      activeBreak,
      pipOpen,
      stable,
      changeMode,
      onSessionSaved,
    ]
  );

  return (
    <TimerContext.Provider value={value}>
      <TimerClockContext.Provider value={secondsLeft}>
        {children}
        {activeBreak && (
          <ActiveBreakModal
            key={activeBreak.id}
            minutes={activeBreak.minutes}
            exercise={activeBreak.exercise}
            onAnotherExercise={changeExercise}
            onBell={playBell}
            onClose={() => setActiveBreak(null)}
          />
        )}
        {/* La ventana flotante es un portal del mismo árbol y no una segunda
            raíz de React: se actualiza en el mismo commit que el estado, sin
            pasar por un effect intermedio, y React la desmonta sola al
            cerrarse. Antes era una raíz aparte re-renderizada desde un effect
            de la pestaña principal: con esa pestaña oculta y estrangulada por
            Edge, los clics de la ventana tardaban en verse reflejados. */}
        {pipWindow &&
          createPortal(
            <MiniTimer
              secondsLeft={secondsLeft}
              phaseLabel={phaseLabel}
              isRunning={state.isRunning}
              isPaused={state.isPaused}
              isRest={state.mode === 'pomodoro' && state.phase !== 'focus'}
              awaitingBreak={awaitingBreak}
              awaitingFocus={awaitingFocus}
              onPause={stable.pause}
              onResume={stable.resume}
              onStop={stable.stop}
              onStart={stable.start}
              onSkip={stable.skipBreak}
              startLabel={startLabel}
            />,
            pipWindow.document.body
          )}
      </TimerClockContext.Provider>
    </TimerContext.Provider>
  );
}
