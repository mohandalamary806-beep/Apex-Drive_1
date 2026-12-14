import { CARS } from './cars.js';

const KEY = 'apex-drive-settings-v1';

export const DEFAULTS = {
  lang: 'en', quality: 'high', mirrorQuality: 'high', resScale: 1, fov: 75, timeOfDay: 'day', fpsLimit: 0, cameraShake: 0.6, showFps: false, fullscreen: true,
  master: 0.8, engine: 0.8, music: 0.35, sfx: 0.8,
  transmission: 'auto', abs: true, tc: true, assist: 0.5, steerSens: 1, traffic: 2, units: 'kmh', hud: true,
  car: 'm5', color: 0,
};

// Allowed values. A stale / hand-edited / corrupted save used to crash the game at start-up (e.g. an unknown quality
// preset made QUALITY[...] undefined) and, because it is persisted, it crashed again on every launch.
const ENUMS = { lang: ['en', 'ar'], quality: ['low', 'medium', 'high', 'ultra'], mirrorQuality: ['off', 'low', 'medium', 'high', 'ultra'], timeOfDay: ['day', 'sunset', 'night'], fpsLimit: [0, 30, 60, 120], transmission: ['auto', 'manual'], traffic: [0, 1, 2, 3], units: ['kmh', 'mph'] };
const RANGES = { resScale: [0.5, 1.5], fov: [55, 110], cameraShake: [0, 1], master: [0, 1], engine: [0, 1], music: [0, 1], sfx: [0, 1], assist: [0, 1], steerSens: [0.5, 2], color: [0, 5] };
const BOOLS = ['showFps', 'fullscreen', 'abs', 'tc', 'hud'];
export function sanitizeSettings(raw) {
  const s = { ...DEFAULTS };
  if (!raw || typeof raw !== 'object') return s;
  for (const k of Object.keys(DEFAULTS)) {
    if (!(k in raw)) continue;
    const v = raw[k];
    if (ENUMS[k]) { if (ENUMS[k].includes(v)) s[k] = v; }
    else if (RANGES[k]) { const n = typeof v === 'number' ? v : NaN; if (Number.isFinite(n)) s[k] = Math.min(RANGES[k][1], Math.max(RANGES[k][0], n)); }
    else if (BOOLS.includes(k)) { if (typeof v === 'boolean') s[k] = v; }
    else if (k === 'car') { if (CARS.some((c) => c.id === v)) s[k] = v; }
  }
  return s;
}

export function loadSettings() {
  try { return sanitizeSettings(JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { return { ...DEFAULTS }; }
}
export function saveSettings(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* storage may be unavailable */ } }

export const I18N = {
  en: {
    title1: 'APEX', title2: 'DRIVE', subtitle: 'Realistic highway driving simulator',
    start: 'Start driving', garage: 'Garage', settings: 'Settings', controls: 'Controls', quit: 'Quit game', back: 'Back', resume: 'Resume', restart: 'Restart run', mainMenu: 'Main menu', drive: 'Drive',
    paused: 'Paused', loading: 'Building the road…', hintMenu: '↑ ↓ to move · Enter to select · F11 fullscreen',
    graphics: 'Graphics', audio: 'Audio', gameplay: 'Gameplay',
    quality: 'Graphics quality', mirrorQuality: 'Mirror quality', resScale: 'Resolution scale', fov: 'Field of view', timeOfDay: 'Time of day', fpsLimit: 'FPS limit', cameraShake: 'Camera shake', showFps: 'Show FPS', fullscreen: 'Fullscreen',
    master: 'Master volume', engine: 'Engine volume', music: 'Radio volume', sfx: 'Effects volume',
    transmission: 'Transmission', abs: 'ABS', tc: 'Traction control', assist: 'Counter-steer assist', steerSens: 'Steering sensitivity', traffic: 'Traffic density', units: 'Speed units', hud: 'Show HUD', lang: 'Language',
    low: 'Low', medium: 'Medium', high: 'High', ultra: 'Ultra', day: 'Day', sunset: 'Sunset', night: 'Night', auto: 'Automatic', manual: 'Manual', kmh: 'km/h', mph: 'mph', unlimited: 'Unlimited',
    credits: 'Credits',
    t0: 'Off', t1: 'Light', t2: 'Normal', t3: 'Heavy', on: 'On', off: 'Off',
    power: 'Power', torque: 'Torque', zero: '0–100 km/h', top: 'Top speed', weight: 'Weight', drivetrain: 'Drivetrain', awd: 'AWD', rwd: 'RWD', color: 'Paint',
    k_throttle: 'Accelerate', k_brake: 'Brake / reverse', k_steer: 'Steer', k_hand: 'Handbrake', k_cam: 'Change camera', k_look: 'Look around', k_shift: 'Shift up / down (manual)', k_trans: 'Auto / manual', k_lights: 'Headlights', k_horn: 'Horn', k_reset: 'Reset car on road', k_music: 'Radio on / off', k_pause: 'Pause', k_fps: 'FPS counter', k_full: 'Fullscreen', k_pad: 'Gamepad supported: stick, triggers, Y = camera',
    loadError: 'The game could not start. Check the game files, then try again.', retry: 'Retry',
    cam_interior: 'Interior camera', cam_chase: 'Chase camera', cam_cinematic: 'Cinematic camera', trans_auto: 'Automatic gearbox', trans_manual: 'Manual gearbox', lights_on: 'Headlights on', lights_off: 'Headlights off', radio_on: 'Radio on', radio_off: 'Radio off', reset: 'Car reset', crash: 'Impact!', ctrlHint: 'C camera · Z X look · Esc pause · R reset',
  },
  ar: {
    title1: 'APEX', title2: 'DRIVE', subtitle: 'محاكي قيادة واقعي على الطريق السريع',
    start: 'ابدأ القيادة', garage: 'الجراج', settings: 'الإعدادات', controls: 'التحكم', quit: 'خروج من اللعبة', back: 'رجوع', resume: 'كمّل', restart: 'ابدأ من جديد', mainMenu: 'القائمة الرئيسية', drive: 'سوق',
    paused: 'إيقاف مؤقت', loading: 'بنجهّز الطريق…', hintMenu: '↑ ↓ للتنقل · Enter للاختيار · F11 شاشة كاملة',
    graphics: 'الجرافيك', audio: 'الصوت', gameplay: 'اللعب',
    quality: 'جودة الجرافيك', mirrorQuality: 'جودة المرايات', resScale: 'دقة الصورة', fov: 'زاوية الرؤية', timeOfDay: 'وقت اليوم', fpsLimit: 'حد الإطارات', cameraShake: 'اهتزاز الكاميرا', showFps: 'عرض الإطارات', fullscreen: 'شاشة كاملة',
    master: 'مستوى الصوت العام', engine: 'صوت الموتور', music: 'صوت الراديو', sfx: 'المؤثرات',
    transmission: 'ناقل الحركة', abs: 'نظام ABS', tc: 'التحكم في الثبات (TC)', assist: 'مساعدة الاستقامة', steerSens: 'حساسية الدركسيون', traffic: 'كثافة الزحمة', units: 'وحدة السرعة', hud: 'عرض العدادات', lang: 'اللغة',
    low: 'منخفضة', medium: 'متوسطة', high: 'عالية', ultra: 'خرافية', day: 'نهار', sunset: 'غروب', night: 'ليل', auto: 'أوتوماتيك', manual: 'مانيوال', kmh: 'كم/س', mph: 'ميل/س', unlimited: 'بدون حد',
    credits: 'الحقوق',
    t0: 'مفيش', t1: 'خفيفة', t2: 'عادية', t3: 'زحمة', on: 'شغّال', off: 'مقفول',
    power: 'القوة', torque: 'العزم', zero: '0–100 كم/س', top: 'السرعة القصوى', weight: 'الوزن', drivetrain: 'الدفع', awd: 'دفع رباعي', rwd: 'دفع خلفي', color: 'اللون',
    k_throttle: 'تسارع', k_brake: 'فرامل / رجوع', k_steer: 'يمين / شمال', k_hand: 'فرملة اليد', k_cam: 'تغيير الكاميرا', k_look: 'لف الشاشة يمين وشمال', k_shift: 'تعشيق أعلى / أقل (مانيوال)', k_trans: 'أوتوماتيك / مانيوال', k_lights: 'النور', k_horn: 'الكلاكس', k_reset: 'رجّع العربية للطريق', k_music: 'الراديو', k_pause: 'إيقاف مؤقت', k_fps: 'عداد الإطارات', k_full: 'شاشة كاملة', k_pad: 'الدراع مدعوم: العصا والزناد، Y = الكاميرا',
    loadError: 'اللعبة مقدرتش تبدأ. اتأكد إن ملفات اللعبة كاملة وجرب تاني.', retry: 'إعادة المحاولة',
    cam_interior: 'كاميرا داخلية', cam_chase: 'كاميرا خارجية', cam_cinematic: 'كاميرا سينمائية', trans_auto: 'ناقل أوتوماتيك', trans_manual: 'ناقل مانيوال', lights_on: 'النور شغّال', lights_off: 'النور مقفول', radio_on: 'الراديو شغّال', radio_off: 'الراديو مقفول', reset: 'اتعدّلت العربية', crash: 'خبطة!', ctrlHint: 'C كاميرا · Z X لف الشاشة · Esc إيقاف · R ريسيت',
  },
};
